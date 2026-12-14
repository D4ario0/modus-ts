/**
 * Limit how much asynchronous work runs at once: at most 4 downloads, at most 2 database
 * writes, at most 10 MB of uploads in flight.
 *
 * A semaphore holds a fixed number of permits. Work takes permits before it starts and gives them
 * back when it ends; when there aren't enough, it waits. Waiters are served strictly in arrival
 * order (FIFO), so a large request is never starved by a stream of small ones.
 *
 * | Task | Use |
 * |---|---|
 * | Run a callback while holding permits (most code) | {@link withPermits} |
 * | Take permits and release them yourself | {@link acquire}, then `permit.release()` |
 * | Take permits only if that won't wait | {@link tryAcquire} |
 * | Inspect | {@link available}, `semaphore.capacity` |
 *
 * Waiting can be cancelled with an `AbortSignal`, which resolves to an {@link Interrupted}
 * error. A callback that throws or rejects becomes a `Panic`, and its permits are still released.
 *
 * @example
 * ```ts
 * import { HttpClient, Semaphore } from "modus-ts";
 *
 * const downloads = Semaphore.make(4);
 * const fetchAll = (urls: string[]) =>
 *   Promise.all(urls.map(url =>
 *     Semaphore.withPermits(downloads, 1, () => HttpClient.fetch(url, { as: "bytes" }))));
 * // At most 4 requests run at once. Each item is Ok(the fetch's own Result), or
 * // Err(Interrupted) if waiting was aborted.
 * ```
 * @module
 */
import * as Num from "./num/index.ts";
import * as Deferred from "./Deferred.ts";
import { Result, TaggedError } from "./internal/result.ts";
import { guardAsync } from "./internal/guard.ts";

/**
 * A waiting {@link acquire} or {@link withPermits} was cancelled by its `AbortSignal`. No
 * permits were taken.
 * @category errors
 */
export class Interrupted extends TaggedError("Semaphore.Interrupted")<{}> {}
/**
 * Permits taken by {@link acquire} or {@link tryAcquire}. Call `release()` exactly when the work
 * ends, usually in a `finally` block. Extra calls do nothing, so a permit is never returned twice.
 * @category model
 */
export interface Permit {
  readonly release: () => void;
}
const brand = Symbol("Semaphore");
/**
 * A semaphore created by {@link make}. `capacity` is the total number of permits; use
 * {@link available} for how many are free right now.
 * @category model
 */
export interface Semaphore {
  readonly [brand]: true;
  readonly capacity: number;
}
type Waiter = {
  count: number;
  ready: Deferred.Deferred<Permit, Interrupted>;
  signal?: AbortSignal;
  abort?: () => void;
};
class State implements Semaphore {
  declare readonly [brand]: true;
  available: number;
  waiters = new Set<Waiter>();
  readonly capacity: number;
  constructor(capacity: number) {
    this.capacity = capacity;
    this.available = capacity;
  }
  lease(count: number): Permit {
    this.available -= count;
    let released = false;
    return {
      release: () => {
        if (released) return;
        released = true;
        this.available += count;
        this.flush();
      },
    };
  }
  flush() {
    while (this.waiters.size) {
      const waiter = this.waiters.values().next().value!;
      if (waiter.count > this.available) break;
      this.waiters.delete(waiter);
      if (waiter.abort) waiter.signal!.removeEventListener("abort", waiter.abort);
      Deferred.succeed(waiter.ready, this.lease(waiter.count));
    }
  }
}
const state = (v: Semaphore) => v as State;
const validate = (count: number, capacity: number) => {
  if (!Num.isSafeInteger(count) || count < 1 || count > capacity) {
    throw new RangeError("Permit count must be a positive integer no greater than capacity");
  }
};
/**
 * Create a semaphore with `capacity` permits, all free.
 *
 * @param capacity - A positive safe integer.
 * @throws RangeError when `capacity` is not a positive safe integer.
 * @example
 * ```ts
 * const writes = Semaphore.make(2);
 * Semaphore.available(writes); // 2
 * ```
 * @category constructors
 */
export function make(capacity: number): Semaphore {
  if (!Num.isSafeInteger(capacity) || capacity < 1)
    throw new RangeError("Semaphore capacity must be a positive integer");
  return new State(capacity);
}
/**
 * Whether a value is a semaphore created by {@link make}.
 * @category guards
 */
export const isSemaphore = (v: unknown): v is Semaphore => v instanceof State;
/**
 * Number of permits not held right now. It can be positive while requests wait, when the
 * request at the front of the queue needs more permits than are free.
 * @category inspection
 */
export const available = (v: Semaphore) => state(v).available;
/**
 * Give the permits back, the same as `permit.release()`. Waiting requests that now fit are served
 * in order. Calling it again does nothing.
 * @category permits
 */
export const release = (permit: Permit) => permit.release();
/**
 * Take permits only if that is possible right now. Returns `undefined` when there aren't enough
 * free permits, and also when other requests are already waiting, so it never jumps the queue.
 *
 * @param count - Permits to take, from 1 to `capacity`. Defaults to 1.
 * @throws RangeError when `count` is not an integer from 1 to `capacity`.
 * @example
 * ```ts
 * const refresh = Semaphore.make(1);
 * const permit = Semaphore.tryAcquire(refresh);
 * if (permit) {
 *   try { await reloadDashboard(); } finally { permit.release(); }
 * } // otherwise a refresh is already running, so skip this one
 * ```
 * @category permits
 */
export function tryAcquire(v: Semaphore, count = 1): Permit | undefined {
  validate(count, v.capacity);
  const s = state(v);
  return !s.waiters.size && s.available >= count ? s.lease(count) : undefined;
}
/**
 * Take permits, waiting in arrival order until enough are free. You must release the permit
 * yourself; prefer {@link withPermits}, which always does.
 *
 * If `signal` aborts while waiting, the request leaves the queue and resolves to
 * `Err(Interrupted)`. An already aborted signal resolves to `Err(Interrupted)` at once.
 *
 * @param count - Permits to take, from 1 to `capacity`. Defaults to 1. Use more than one to
 *   weight heavier work, such as one permit per megabyte.
 * @param signal - Cancels the wait. It has no effect once the permits are granted.
 * @returns `Ok(permit)`, or `Err(Interrupted)` when the wait was aborted.
 * @throws RangeError when `count` is not an integer from 1 to `capacity`.
 * @example
 * ```ts
 * const uploads = Semaphore.make(10); // 10 MB in flight
 * const acquired = await Semaphore.acquire(uploads, file.sizeInMb, AbortSignal.timeout(5000));
 * if (acquired.isOk()) {
 *   try { await upload(file); } finally { acquired.value.release(); }
 * }
 * ```
 * @category permits
 */
export function acquire(v: Semaphore, count = 1, signal?: AbortSignal): Promise<Result<Permit, Interrupted>> {
  if (signal?.aborted) {
    validate(count, v.capacity);
    return Promise.resolve(Result.err(new Interrupted({})));
  }
  const permit = tryAcquire(v, count);
  if (permit) return Promise.resolve(Result.ok(permit));

  const s = state(v);
  const ready = Deferred.make<Permit, Interrupted>();
  const waiter: Waiter = { count, ready, signal };
  if (signal) {
    waiter.abort = () => {
      if (!s.waiters.delete(waiter)) return;
      Deferred.fail(ready, new Interrupted({}));
      s.flush();
    };
    signal.addEventListener("abort", waiter.abort, { once: true });
  }
  s.waiters.add(waiter);
  return Deferred.await(ready);
}
/**
 * Wait for permits, run `fn`, and release the permits when it settles. This is the safest way to
 * use a semaphore, because the permits can't leak.
 *
 * A callback that throws or rejects is treated as a bug: the permits are released and the
 * returned promise rejects with a `Panic` whose `cause` is the original error. Return a `Result`
 * from `fn` for expected failures; it is passed through as the `Ok` value.
 *
 * @param count - Permits to hold while `fn` runs, from 1 to `capacity`.
 * @param fn - The work to run. May be synchronous or asynchronous.
 * @param signal - Cancels the wait for permits. It does not cancel `fn` once it has started.
 * @returns `Ok` with `fn`'s value, or `Err(Interrupted)` if the wait was aborted.
 * @throws RangeError when `count` is not an integer from 1 to `capacity`.
 * @example
 * ```ts
 * const db = Semaphore.make(2);
 * const saved = await Semaphore.withPermits(db, 1, () => saveInvoice(invoice));
 * saved.isOk(); // true once the write finished
 * ```
 * @category permits
 */
export async function withPermits<A>(
  v: Semaphore,
  count: number,
  fn: () => A | Promise<A>,
  signal?: AbortSignal,
): Promise<Result<A, Interrupted>> {
  const acquired = await acquire(v, count, signal);
  if (acquired.isErr()) return acquired;
  try {
    return Result.ok(await guardAsync("Semaphore.withPermits", fn));
  } finally {
    acquired.value.release();
  }
}
