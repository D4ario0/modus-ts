/**
 * Retry operations that return a `Result` or a promise of one. The first attempt
 * runs immediately. After each `Err`, the policy decides how long to wait in
 * milliseconds or whether to return that error. An `Ok` always stops the loop.
 *
 * Use `recurs` for immediate retries, `fixed` for a constant delay, or
 * `exponential` to increase the delay after each failure. Wrap a policy in
 * `whileError` to retry only transient failures.
 *
 * @example
 * ```ts
 * import { Result, Schedule } from "modus.ts";
 *
 * const policy = Schedule.whileError(
 *   Schedule.exponential(100, { retries: 3, maxDelay: 250 }),
 *   (error: string) => error === "busy",
 * );
 * let attempts = 0;
 * const result = await Schedule.retry(policy, () =>
 *   ++attempts < 3 ? Result.error("busy") : Result.ok("ready")
 * );
 * if (result.ok) console.log(result.value); // "ready" after waits of 100 ms and 200 ms
 * ```
 * @module
 */
import * as Clock from "../Clock/Clock.ts";
import * as Num from "../Num/Num.ts";
import * as Random from "../Random/Random.ts";
import { guard, guardAsync } from "../internal/guard.ts";
import { AsyncResult, Result, TaggedError } from "../Result/Result.ts";

/**
 * A retry setting, delay decision or random sample is out of range.
 *
 * @category errors
 */
export class InvalidPolicy extends /* @__PURE__ */ TaggedError("Schedule.InvalidPolicy")<{
  field: "delay" | "retries" | "factor" | "maxDelay" | "random";
  value: number;
}> {}

/**
 * A policy validation or clock failure, distinct from an operation error.
 *
 * @category errors
 */
export type RetryError = InvalidPolicy | Clock.InvalidDuration | Clock.Interrupted;
type Decision = Result<number | undefined, InvalidPolicy>;
/**
 * A retry number starts at 1. Returning undefined stops after the latest failure.
 *
 * @category types
 */
export type Schedule<E = unknown> = (retry: number, error: E) => number | undefined | Decision;
type Policy<E = unknown> = Result<Schedule<E>, InvalidPolicy>;
type Input<E> = Schedule<E> | Policy<E>;
/**
 * Settings for constructing a schedule.
 *
 * @category configuration
 */
export interface Options {
  /** Excludes the initial attempt. */
  readonly retries: number;
}

const invalid = (field: InvalidPolicy["field"], value: number) =>
  Result.error(new InvalidPolicy({ field, value }));
const validDelay = (n: number) => Num.isFinite(n) && n >= 0 && n <= Number.MAX_SAFE_INTEGER;

function decide<E>(schedule: Schedule<E>, count: number, error: E): Decision {
  const decision = guard("Schedule policy", () => schedule(count, error));
  if (typeof decision === "object" && !decision.ok) return decision;
  const delay = typeof decision === "object" ? decision.value : decision;
  return delay === undefined || validDelay(delay) ? Result.ok(delay) : invalid("delay", delay);
}

/**
 * Retry immediately up to the given number of times.
 *
 * @returns `InvalidPolicy` unless `retries` is a non-negative safe integer.
 *
 * @category construction
 */
export function recurs(retries: number): Policy {
  return fixed(0, { retries });
}

/**
 * Use the same delay in milliseconds before every retry.
 *
 * @returns `InvalidPolicy` for a negative or unsafe retry count, or a delay outside the finite range from zero to `Number.MAX_SAFE_INTEGER` milliseconds.
 *
 * @category construction
 */
export function fixed(delay: number, { retries }: Options): Policy {
  if (!validDelay(delay)) return invalid("delay", delay);
  if (!Num.isSafeInteger(retries) || retries < 0) return invalid("retries", retries);
  return Result.ok((retry: number) => (retry <= retries ? delay : undefined));
}

/**
 * The maximum caps every wait, including the first.
 *
 * @returns `InvalidPolicy` for invalid retry counts or delays, or a non-finite factor or one below 1. The factor defaults to 2.
 *
 * @category construction
 */
export function exponential(
  delay: number,
  {
    retries,
    factor = 2,
    maxDelay = Number.MAX_SAFE_INTEGER,
  }: Options & { readonly factor?: number; readonly maxDelay?: number },
): Policy {
  const base = fixed(delay, { retries });
  if (!base.ok) return base;
  if (!validDelay(maxDelay)) return invalid("maxDelay", maxDelay);
  if (!Num.isFinite(factor) || factor < 1) return invalid("factor", factor);
  return Result.ok((retry: number) =>
    retry <= retries
      ? Math.min(maxDelay, delay === 0 ? 0 : delay * factor ** (retry - 1))
      : undefined,
  );
}

/**
 * Multiply each delay by a random fraction in `[0, 1)`. The policy returns `InvalidPolicy`
 * if the sample is non-finite or out of range.
 *
 * @category configuration
 */
export function jitter<E>(input: Input<E>, random: () => number = Random.next): Policy<E> {
  if (typeof input !== "function" && !input.ok) return input;
  const schedule = typeof input === "function" ? input : input.value;
  const policy: Schedule<E> = (retry, error) => {
    const delay = decide(schedule, retry, error);
    if (!delay.ok || delay.value === undefined) return delay;
    const n = guard("Schedule.jitter random", random);
    return Num.isFinite(n) && n >= 0 && n < 1 ? delay.value * n : invalid("random", n);
  };
  return Result.ok(policy);
}

/**
 * Retry only while the latest error satisfies the predicate and the policy permits another attempt.
 *
 * @category configuration
 */
export function whileError<E>(input: Input<E>, predicate: (error: E) => boolean): Policy<E> {
  if (typeof input !== "function" && !input.ok) return input;
  const schedule = typeof input === "function" ? input : input.value;
  return Result.ok((retry: number, error: E) =>
    guard("Schedule.whileError predicate", () => predicate(error))
      ? decide(schedule, retry, error)
      : undefined,
  );
}
type Outcome = Result<any, any>;
/**
 * Override how the retry loop waits between attempts.
 *
 * @category configuration
 */
export interface RetryOptions {
  readonly clock?: Pick<Clock.Clock, "sleep">;
  /** A custom wait overrides the clock. */
  readonly sleep?: (milliseconds: number) => void | Promise<void>;
}

/**
 * Run the operation once, then retry each `Err` until the policy stops.
 * Return the first `Ok` or the last `Err`. A thrown exception or rejected promise
 * from a callback rejects the retry promise with a `Panic`.
 *
 * Supply `sleep` to control positive waits. Zero delays skip `sleep`.
 *
 * @returns `InvalidPolicy` for invalid settings or decisions, or the clock failure if waiting fails.
 * An invalid initial policy prevents even the first attempt.
 *
 * @example
 * ```ts
 * import { Result, Schedule } from "modus.ts";
 *
 * const waits: number[] = [];
 * const result = await Schedule.retry(
 *   Schedule.fixed(50, { retries: 2 }),
 *   () => Result.error("busy"),
 *   { sleep: ms => { waits.push(ms); } },
 * );
 * // Three attempts return Err("busy"). waits is [50, 50].
 * ```
 *
 * @category execution
 */
export function retry<R extends Outcome>(
  schedule: Input<NoInfer<R["$inferError"]>>,
  operation: () => R | Promise<R>,
  options?: RetryOptions,
): AsyncResult<R["$inferValue"], R["$inferError"] | RetryError> {
  return new AsyncResult((resolve, reject) => {
    if (typeof schedule !== "function" && !schedule.ok) return resolve(schedule);
    run(typeof schedule === "function" ? schedule : schedule.value, operation, options).then(
      resolve,
      reject,
    );
  });
}

async function run<R extends Outcome>(
  schedule: Schedule<R["$inferError"]>,
  operation: () => R | Promise<R>,
  options: RetryOptions = {},
): Promise<R | Result.Error<RetryError>> {
  const clock = options.clock ?? Clock.system;
  for (let count = 1; ; count++) {
    const result = await guardAsync("Schedule.retry operation", operation);
    if (result.ok) return result;
    const decision = decide(schedule, count, result.error);
    if (!decision.ok) return decision;
    const delay = decision.value;
    if (delay === undefined) return result;
    if (delay === 0) continue;
    const { sleep } = options;
    if (sleep) await guardAsync("Schedule.retry sleep", () => sleep(delay));
    else {
      const wait = await clock.sleep(delay);
      if (!wait.ok) return wait;
    }
  }
}
