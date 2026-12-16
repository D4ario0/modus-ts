/** Wall time, monotonic elapsed milliseconds and cancellable waits. */
import * as Deferred from "../Deferred/Deferred.ts";
import { TaggedError } from "../Errors/TaggedError.ts";
import * as Num from "../Num/Num.ts";
import { AsyncResult, Result } from "../Result/Result.ts";
import { Temporal } from "../Temporal/Temporal.ts";

export type Delay = number | Temporal.Duration;

export class InvalidDuration extends /* @__PURE__ */ TaggedError("Clock.InvalidDuration")<{
  message: string;
}> {}

export class Interrupted extends /* @__PURE__ */ TaggedError("Clock.Interrupted")<{}> {}

export interface Clock {
  now(): Temporal.Instant;
  /** Milliseconds from a clock-specific origin. Only compare readings of the same clock. */
  monotonic(): number;
  sleep(delay: Delay, signal?: AbortSignal): AsyncResult<void, InvalidDuration | Interrupted>;
}

export interface Manual extends Clock {
  /** Advance both readings atomically, resolving due waits in deadline order. */
  advance(delay: Delay): Result<void, InvalidDuration>;
}

const invalid = (message: string) => Result.error(new InvalidDuration({ message }));
const perMillisecond = 1_000_000n;

function nanos(delay: Delay): Result<bigint, InvalidDuration> {
  if (typeof delay === "number") {
    if (!Num.isFinite(delay) || delay < 0 || delay > Number.MAX_SAFE_INTEGER)
      return invalid("Expected non-negative milliseconds within the safe integer range");
    const whole = Math.trunc(delay);
    return Result.ok(BigInt(whole) * perMillisecond + BigInt(Math.round((delay - whole) * 1e6)));
  }
  if (delay.sign < 0 || delay.years || delay.months || delay.weeks || delay.days)
    return invalid("Expected a non-negative elapsed duration in hours or smaller units");
  const ns =
    BigInt(delay.hours) * 3_600_000_000_000n +
    BigInt(delay.minutes) * 60_000_000_000n +
    BigInt(delay.seconds) * 1_000_000_000n +
    BigInt(delay.milliseconds) * perMillisecond +
    BigInt(delay.microseconds) * 1000n +
    BigInt(delay.nanoseconds);
  return ns <= BigInt(Number.MAX_SAFE_INTEGER) * perMillisecond
    ? Result.ok(ns)
    : invalid("Duration exceeds the safe millisecond range");
}

/** Convert fixed elapsed time to milliseconds, including fractional milliseconds. */
export function milliseconds(delay: Delay): Result<number, InvalidDuration> {
  return nanos(delay).map((ns) => Number(ns / perMillisecond) + Number(ns % perMillisecond) / 1e6);
}

type Register = (ns: bigint, wake: () => void) => () => void;

function sleeper(register: Register): Clock["sleep"] {
  return (delay, signal) => {
    const ns = nanos(delay);
    if (!ns.ok) return AsyncResult.error(ns.error);
    if (signal?.aborted) return AsyncResult.error(new Interrupted());
    const ready = Deferred.make<void, Interrupted>();
    const cancel = register(ns.value, () => {
      signal?.removeEventListener("abort", abort);
      Deferred.succeed(ready, undefined);
    });
    function abort() {
      cancel();
      Deferred.fail(ready, new Interrupted());
    }
    if (!Deferred.isDone(ready)) signal?.addEventListener("abort", abort, { once: true });
    return Deferred.await(ready);
  };
}

/** System wall time at millisecond resolution. */
export const now = () => Temporal.Instant.fromEpochMilliseconds(Date.now());
export const monotonic = () => performance.now();

/** Long waits are split to respect the host's signed 32-bit timer limit. */
export const sleep = /* @__PURE__ */ sleeper((ns, wake) => {
  let remaining = Number((ns + perMillisecond - 1n) / perMillisecond);
  let timer: ReturnType<typeof setTimeout>;
  function arm() {
    const chunk = Math.min(remaining, 2_147_483_647);
    remaining -= chunk;
    timer = setTimeout(remaining > 0 ? arm : wake, chunk);
  }
  arm();
  return () => clearTimeout(timer);
});

export const system: Clock = /* @__PURE__ */ Object.freeze({ now, monotonic, sleep });

/** An isolated clock starting at the Unix epoch by default, with no real timers. */
export function manual(start = Temporal.Instant.fromEpochMilliseconds(0)): Manual {
  let instant = start;
  let elapsed = 0n;
  const pending = new Set<{ deadline: bigint; wake: () => void }>();
  return {
    now: () => instant,
    monotonic: () => Number(elapsed) / 1e6,
    sleep: sleeper((ns, wake) => {
      const entry = { deadline: elapsed + ns, wake };
      if (ns === 0n) wake();
      else pending.add(entry);
      return () => pending.delete(entry);
    }),
    advance(delay) {
      const ns = nanos(delay);
      if (!ns.ok) return ns;
      const next = Result.try(
        () => Temporal.Instant.fromEpochNanoseconds(instant.epochNanoseconds + ns.value),
        () => new InvalidDuration({ message: "Advance exceeds the Temporal instant range" }),
      );
      if (!next.ok) return next;
      instant = next.value;
      elapsed += ns.value;
      const due = [...pending]
        .filter((entry) => entry.deadline <= elapsed)
        .sort((a, b) => Number(a.deadline - b.deadline));
      for (const entry of due) {
        pending.delete(entry);
        entry.wake();
      }
      return Result.ok();
    },
  };
}
