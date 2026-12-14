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
 *   ++attempts < 3 ? Result.err("busy") : Result.ok("ready")
 * );
 * result.unwrap(); // "ready" after waits of 100 ms and 200 ms
 * ```
 * @module
 */
import * as Num from "./num/index.ts";
import * as Random from "./random/index.ts";
import { guard, guardAsync } from "./internal/guard.ts";
import type { Result } from "./internal/result.ts";

/** Receives the retry number (starting at 1) and the latest error. Return a finite, non-negative delay in milliseconds or `undefined` to stop. */
export type Schedule<E = unknown> = (retry: number, error: E) => number | undefined;
/** Options shared by delay policies. `retries` excludes the initial attempt. */
export interface Options {
  /** Maximum number of retries. Use zero for a single attempt. Must be a non-negative safe integer. */
  readonly retries: number;
}
const checkRetries = (n: number) => {
  if (!Num.isSafeInteger(n) || n < 0) throw new RangeError("retries must be a non-negative safe integer");
};
const checkDelay = (n: number) => {
  if (!Num.isFinite(n) || n < 0) throw new RangeError("delay must be finite and non-negative");
};
/** Retry at most `retries` times without delay. */
export function recurs(retries: number): Schedule {
  return fixed(0, { retries });
}
/** Wait `delay` milliseconds after each failure before starting the next attempt. */
export function fixed(delay: number, { retries }: Options): Schedule {
  checkDelay(delay);
  checkRetries(retries);
  return (retry) => (retry <= retries ? delay : undefined);
}
/** Start with `delay` milliseconds and multiply by `factor` (default 2) on each
 * subsequent retry. `maxDelay` caps every wait, including the first. For example,
 * a delay of 100 and a cap of 250 give waits of 100, 200, 250, 250, and so on.
 * Delays must be finite and non-negative. The factor must be finite and at least 1. */
export function exponential(
  delay: number,
  {
    retries,
    factor = 2,
    maxDelay = Number.MAX_SAFE_INTEGER,
  }: Options & { readonly factor?: number; readonly maxDelay?: number },
): Schedule {
  checkDelay(delay);
  checkDelay(maxDelay);
  checkRetries(retries);
  if (!Num.isFinite(factor) || factor < 1) throw new RangeError("factor must be finite and at least 1");
  return (retry) =>
    retry <= retries ? Math.min(maxDelay, delay === 0 ? 0 : delay * factor ** (retry - 1)) : undefined;
}
/** Spread retries across time by multiplying each delay by a random number in
 * `[0, 1)`. Pass `() => 0.5` in tests to halve every delay predictably. */
export function jitter<E>(schedule: Schedule<E>, random: () => number = Random.next): Schedule<E> {
  return (retry, error) => {
    const delay = guard("Schedule.jitter policy", () => schedule(retry, error));
    if (delay === undefined) return undefined;
    checkDelay(delay);
    const n = guard("Schedule.jitter random", random);
    if (!Num.isFinite(n) || n < 0 || n >= 1) throw new RangeError("random must return a number in [0, 1)");
    return delay * n;
  };
}
/** Check the latest error before consulting the policy. Return `false` from the predicate to stop immediately. */
export function whileError<E>(schedule: Schedule<E>, predicate: (error: E) => boolean): Schedule<E> {
  return (retry, error) =>
    guard("Schedule.whileError predicate", () => predicate(error))
      ? guard("Schedule.whileError policy", () => schedule(retry, error))
      : undefined;
}
/** Run the operation once, then retry each `Err` until the policy stops.
 * Return the first `Ok` or the last `Err`. A thrown exception or rejected promise
 * from a callback rejects the retry promise with a `Panic`.
 *
 * Supply `sleep` to control positive waits. Zero delays skip `sleep`.
 *
 * @example
 * ```ts
 * import { Result, Schedule } from "modus.ts";
 *
 * const waits: number[] = [];
 * const result = await Schedule.retry(
 *   Schedule.fixed(50, { retries: 2 }),
 *   () => Result.err("busy"),
 *   { sleep: ms => { waits.push(ms); } },
 * );
 * // Three attempts return Err("busy"). waits is [50, 50].
 * ```
  */
export async function retry<A, E>(
  schedule: Schedule<NoInfer<E>>,
  operation: () => Result<A, E> | Promise<Result<A, E>>,
  options: { readonly sleep?: (milliseconds: number) => void | Promise<void> } = {},
): Promise<Result<A, E>> {
  const sleep =
    options.sleep ??
    (async (ms: number) => {
      while (ms > 0) {
        const chunk = Math.min(ms, 2_147_483_647);
        await new Promise<void>((resolve) => setTimeout(resolve, chunk));
        ms -= chunk;
      }
    });
  for (let count = 1; ; count++) {
    const result = await guardAsync("Schedule.retry operation", operation);
    if (result.isOk()) return result;
    const delay = guard("Schedule.retry policy", () => schedule(count, result.error));
    if (delay === undefined) return result;
    checkDelay(delay);
    if (delay > 0) await guardAsync("Schedule.retry sleep", () => sleep(delay));
  }
}
