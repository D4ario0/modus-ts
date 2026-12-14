/**
 * Coordinate asynchronous work with a value that can be completed once. Multiple
 * callers can await the same success or error. Use `poll` to inspect the outcome
 * without waiting, or `isDone` to check whether it has completed.
 *
 * @example
 * ```ts
 * const ready = Deferred.make<string>();
 * Deferred.succeed(ready, "ready");
 * const result = await Deferred.await(ready); // Ok("ready")
 * ```
 * @module
 */
import { Result } from "./internal/result.ts";

const brand = Symbol("Deferred");
/** A one-shot result that can be completed exactly once. */
export interface Deferred<A, E = never> {
  readonly [brand]: (value: A, error: E) => [A, E];
}
class State<A, E> implements Deferred<A, E> {
  declare readonly [brand]: (value: A, error: E) => [A, E];
  result?: Result<A, E>;
  readonly completion = Promise.withResolvers<Result<A, E>>();
}
const state = <A, E>(v: Deferred<A, E>) => v as State<A, E>;
/** Create an incomplete deferred value. */
export const make = <A, E = never>(): Deferred<A, E> => new State<A, E>();
/** Test whether a value is a deferred. */
export const isDeferred = (v: unknown): v is Deferred<unknown, unknown> => v instanceof State;
/** Complete with a result, returning false if already completed. */
export function complete<A, E>(v: Deferred<A, E>, result: Result<NoInfer<A>, NoInfer<E>>): boolean {
  const s = state(v);
  if (s.result !== undefined) return false;
  s.result = result;
  s.completion.resolve(result);
  return true;
}
/** Complete successfully, returning false if already completed. */
export const succeed = <A, E>(v: Deferred<A, E>, value: NoInfer<A>) => complete(v, Result.ok(value));
/** Complete with an error, returning false if already completed. */
export const fail = <A, E>(v: Deferred<A, E>, error: NoInfer<E>) => complete(v, Result.err(error));
/** Return the completed result, or undefined if still pending. */
export const poll = <A, E>(v: Deferred<A, E>): Result<A, E> | undefined => state(v).result;
/** Check whether completion has occurred. */
export const isDone = <A, E>(v: Deferred<A, E>) => state(v).result !== undefined;
const awaitResult = <A, E>(v: Deferred<A, E>): Promise<Result<A, E>> => state(v).completion.promise;
/** Wait for the shared result. */
export { awaitResult as await };
