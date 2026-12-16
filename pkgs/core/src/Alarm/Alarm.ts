/**
 * Schedule, replace or cancel a single deadline locally or through a host backend.
 * Setting a new deadline replaces the pending one.
 *
 * @example
 * ```ts
 * import { Alarm } from "modus.ts";
 *
 * const alarm = Alarm.make(at => { console.log(at); });
 * await alarm.delete();
 * await alarm.get(); // Ok(undefined)
 * ```
 * @module
 */
import { TaggedError } from "../Errors/TaggedError.ts";
import * as Clock from "../Clock/Clock.ts";
import { AsyncResult, Result } from "../Result/Result.ts";
import { Temporal } from "../Temporal/Temporal.ts";

type Instant = Temporal.Instant;

/**
 * Custom hosts own storage, delivery and retries. Register the handler with the host.
 *
 * @category types
 */
export interface Backend<E> {
  /** Read the pending deadline, or `undefined` if none is set. */
  get(): Promise<Result<Instant | undefined, E>>;
  /** Replace the pending deadline. Success confirms scheduling, not delivery. */
  set(at: Instant): Promise<Result<void, E>>;
  /** Cancel the pending deadline. */
  delete(): Promise<Result<void, E>>;
}

/**
 * A single pending deadline. Backend failures use the error channel `E`.
 *
 * @category types
 */
export interface Alarm<E = never> {
  /** Read the pending deadline, or `undefined` if none is set. */
  get(): AsyncResult<Instant | undefined, E>;
  /** Replace the pending deadline. Success confirms scheduling, not delivery. */
  set(at: Instant): AsyncResult<void, E>;
  /** Cancel the pending deadline. */
  delete(): AsyncResult<void, E>;
}

/**
 * Adapt a host's single alarm slot without starting any local timers.
 *
 * @category construction
 */
export function fromBackend<E>(backend: Backend<E>): Alarm<E> {
  return {
    get: () => new AsyncResult((resolve, reject) => backend.get().then(resolve, reject)),
    set: (at) => new AsyncResult((resolve, reject) => backend.set(at).then(resolve, reject)),
    delete: () => new AsyncResult((resolve, reject) => backend.delete().then(resolve, reject)),
  };
}

/**
 * A scheduled delivery failed after set() accepted the deadline.
 *
 * @category errors
 */
export class DeliveryError extends /* @__PURE__ */ TaggedError("Alarm.DeliveryError")<{
  at: Instant;
  phase: "wait" | "handler";
  cause: unknown;
}> {}

/**
 * An in-process alarm with a record of the latest delivery failure.
 *
 * @category types
 */
export interface LocalAlarm extends Alarm {
  /** Most recent delivery failure, retained until another failure replaces it. */
  lastError(): DeliveryError | undefined;
}

/**
 * Create an in-process alarm. The slot is cleared before delivery so the handler can reschedule.
 *
 * @returns A local alarm. Wait or handler failures appear in `lastError()` as `DeliveryError`, not in the result of `set()`.
 *
 * @category construction
 */
export function make(
  handler: (at: Instant) => void | Promise<void>,
  options: { clock?: Clock.Clock; onError?: (cause: unknown) => void } = {},
): LocalAlarm {
  const clock = options.clock ?? Clock.system;
  let failure: DeliveryError | undefined;
  let pending: Instant | undefined;
  let controller: AbortController | undefined;

  function cancel() {
    controller?.abort();
    controller = undefined;
    pending = undefined;
  }

  function report(at: Instant, phase: "wait" | "handler", cause: unknown) {
    failure = new DeliveryError({ at, phase, cause });
    options.onError?.(cause);
  }

  async function deliver(at: Instant, signal: AbortSignal) {
    try {
      do {
        const ns = at.epochNanoseconds - clock.now().epochNanoseconds;
        const delay = Math.min(2_147_483_647, Math.max(0, Number(ns) / 1e6));
        const wait = await clock.sleep(delay, signal);
        if (signal.aborted) return;
        if (!wait.ok) {
          cancel();
          report(at, "wait", wait.error);
          return;
        }
      } while (Temporal.Instant.compare(clock.now(), at) < 0);
    } catch (cause) {
      // A cancelled wait can reject after a replacement has been armed.
      if (signal.aborted) return;
      cancel();
      report(at, "wait", cause);
      return;
    }
    cancel();
    try {
      await handler(at);
    } catch (cause) {
      report(at, "handler", cause);
    }
  }

  return {
    lastError: () => failure,
    get: () => AsyncResult.ok(pending),
    set(at) {
      cancel();
      pending = at;
      controller = new AbortController();
      void deliver(at, controller.signal);
      return AsyncResult.ok(undefined);
    },
    delete() {
      cancel();
      return AsyncResult.ok(undefined);
    },
  };
}
