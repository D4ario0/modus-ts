/**
 * Result-aware helpers for synchronous iterables.
 *
 * Plain operations (`map`, `filter`, `take`, `drop`, `flatMap`, `reduce`, `toArray`,
 * `Iterator.concat`) are native on `Iterator`, so they are not rewritten here. This module also adds
 * what native helpers lack: operations over `Iterable<Result<T, E>>`.
 *
 * Callbacks follow better-result's rule: a callback that throws is a defect and becomes a `Panic`.
 *
 * Convention for a fallible stream: **it ends after its first `Err`**. Every Result-aware function here
 * preserves that and stops pulling from its source as soon as it sees one. For streams whose
 * errors are per item, drain with {@link partitionResult} instead.
 *
 * @example
 * ```ts
 * import { Iter, Result, Xml } from "modus-ts";
 *
 * const types = Iter.collectResult(
 *   Iter.mapOk(Xml.events("<a><b/></a>"), (e) => e.type),
 * ).unwrap();
 * // ["start", "start", "end", "end"]
 * ```
 *
 * @module
 */

import { guard } from "../internal/guard.ts";
import { Result } from "../internal/result.ts";

/**
 * Lazily transform plain items and yield only successful values. Each callback
 * `Err` skips one item. The index counts all inputs, including skipped items.
 * @example
 * ```ts
 * [...Iter.filterMap(["2", "bad", "3"], Num.parseInteger)]; // [2, 3]
 * ```
 * @category transformations
 */
export function* filterMap<T, U, E>(
  v: Iterable<T>,
  f: (item: T, index: number) => Result<U, E>,
): Generator<U, void, undefined> {
  let i = 0;
  for (const item of v) {
    const result = guard("Iter.filterMap callback", () => f(item, i++));
    if (Result.isOk(result)) yield result.value;
  }
}

/**
 * Lift plain values into an infallible stream of `Ok`, to feed the Result-aware functions.
 *
 * @param v - Any iterable.
 * @example
 * ```ts
 * [...Iter.ok([1, 2])]; // [Ok(1), Ok(2)]
 * ```
 * @category constructors
 */
export function* ok<T>(v: Iterable<T>): Generator<Result<T, never>, void, undefined> {
  for (const x of v) yield Result.ok(x);
}

/**
 * Collect every `Ok` into an array, or return the first `Err` and stop pulling from the source.
 *
 * For an array or tuple of Results use `Result.all`, which also preserves tuple types. This is
 * the lazy, `Iterable`-typed counterpart for streams.
 *
 * @param v - A fallible stream.
 * @returns `Ok` with all values, or the first `Err`.
 * @example
 * ```ts
 * Iter.collectResult(Iter.ok([1, 2, 3])).unwrap(); // [1, 2, 3]
 * ```
 * @category consuming
 */
export const collectResult = <T, E>(v: Iterable<Result<T, E>>): Result<T[], E> => {
  const out: T[] = [];
  for (const r of v) {
    if (Result.isError(r)) return Result.err(r.error);
    out.push(r.value);
  }
  return Result.ok(out);
};

/**
 * Split into `[oks, errors]` in input order, draining the whole source: unlike
 * {@link collectResult}, an `Err` does not stop it. For streams whose errors are per item (a
 * batch of records), not terminal. For arrays, `Result.partition` does the same with precise types.
 *
 * @param v - A stream of Results.
 * @example
 * ```ts
 * Iter.partitionResult([Result.ok(1), Result.err("a"), Result.ok(2)]); // [[1, 2], ["a"]]
 * ```
 * @category consuming
 */
export const partitionResult = <T, E>(v: Iterable<Result<T, E>>): [T[], E[]] => {
  const oks: T[] = [];
  const errors: E[] = [];
  for (const r of v) {
    if (Result.isError(r)) errors.push(r.error);
    else oks.push(r.value);
  }
  return [oks, errors];
};

/**
 * Transform each `Ok`. The first `Err` is passed through and ends the stream.
 *
 * @param v - A fallible stream.
 * @param f - Maps a success value. A throw is a defect and becomes a `Panic`.
 * @example
 * ```ts
 * Iter.collectResult(Iter.mapOk(Iter.ok([1, 2]), n => n * 10)).unwrap(); // [10, 20]
 * ```
 * @category combinators
 */
export function* mapOk<T, U, E>(
  v: Iterable<Result<T, E>>,
  f: (t: T) => U,
): Generator<Result<U, E>, void, undefined> {
  for (const r of v) {
    if (Result.isError(r)) return yield Result.err(r.error);
    yield r.map(f);
  }
}

/**
 * Transform the error of the `Err` that ends the stream; successes pass through untouched.
 *
 * @param v - A fallible stream.
 * @param f - Maps the error, for example to translate a lower-level error into your own.
 * @example
 * ```ts
 * const labelled = Iter.mapError(Xml.events("<a>"), e => new Error("bad xml", { cause: e }));
 * ```
 * @category combinators
 */
export function* mapError<T, E, E2>(
  v: Iterable<Result<T, E>>,
  f: (e: E) => E2,
): Generator<Result<T, E2>, void, undefined> {
  for (const r of v) {
    if (Result.isError(r)) return yield Result.err(guard("Iter.mapError callback", () => f(r.error)));
    yield Result.ok(r.value);
  }
}

/**
 * Chain a fallible step onto each `Ok`. The first `Err`, from the source or from `f`, ends the stream.
 *
 * @param v - A fallible stream.
 * @param f - Returns a `Result` for each success value.
 * @example
 * ```ts
 * const halved = Iter.andThen(Iter.ok([2, 4, 5]), (n) =>
 *   n % 2 === 0 ? Result.ok(n / 2) : Result.err("odd"));
 * // Ok(1), Ok(2), Err("odd")
 * ```
 * @category combinators
 */
export function* andThen<T, U, E, E2>(
  v: Iterable<Result<T, E>>,
  f: (t: T) => Result<U, E2>,
): Generator<Result<U, E | E2>, void, undefined> {
  for (const r of v) {
    if (Result.isError(r)) return yield Result.err(r.error);
    const next: Result<U, E | E2> = r.andThen(f);
    yield next;
    if (Result.isError(next)) return;
  }
}

/**
 * Run a side effect on each `Ok`, passing everything through unchanged. Ends after the first `Err`.
 *
 * @param v - A fallible stream.
 * @param f - Called with each success value.
 * @example
 * ```ts
 * Iter.collectResult(Iter.tap(Iter.ok([1, 2]), n => console.log(n))).unwrap(); // logs 1, 2
 * ```
 * @category combinators
 */
export function* tap<T, E>(
  v: Iterable<Result<T, E>>,
  f: (t: T) => void,
): Generator<Result<T, E>, void, undefined> {
  for (const r of v) {
    if (Result.isOk(r)) guard("Iter.tap callback", () => f(r.value));
    yield r;
    if (Result.isError(r)) return;
  }
}

/**
 * Group `Ok` values into arrays of `n`; the last group may be shorter. On `Err`, the partial
 * group is dropped and the `Err` is yielded: the stream failed, so it is not a clean boundary.
 *
 * @param v - A fallible stream.
 * @param n - Group size, a positive integer. Anything else throws `RangeError` (a programmer error).
 * @example
 * ```ts
 * Iter.collectResult(Iter.chunk(Iter.ok([1, 2, 3]), 2)).unwrap(); // [[1, 2], [3]]
 * ```
 * @category combinators
 */
export function* chunk<T, E>(
  v: Iterable<Result<T, E>>,
  n: number,
): Generator<Result<T[], E>, void, undefined> {
  if (!(n >= 1) || !Number.isInteger(n)) throw new RangeError("chunk size must be a positive integer");
  let buf: T[] = [];
  for (const r of v) {
    if (Result.isError(r)) return yield Result.err(r.error);
    buf.push(r.value);
    if (buf.length === n) {
      yield Result.ok(buf);
      buf = [];
    }
  }
  if (buf.length > 0) yield Result.ok(buf);
}

/**
 * Batch plain values lazily.
 *
 * @param v - Any iterable.
 * @param n - Batch size, a positive integer. Anything else throws `RangeError`.
 * @example
 * ```ts
 * [...Iter.chunkValues([1, 2, 3, 4, 5], 2)]; // [[1, 2], [3, 4], [5]]
 * ```
 * @category combinators
 */
export function* chunkValues<T>(v: Iterable<T>, n: number): Generator<T[]> {
  if (!Number.isInteger(n) || n < 1) throw new RangeError("chunk size must be a positive integer");
  let batch: T[] = [];
  for (const item of v) {
    batch.push(item);
    if (batch.length === n) {
      yield batch;
      batch = [];
    }
  }
  if (batch.length) yield batch;
}

/**
 * Yield the first item for each key and skip later items with the same key.
 * Remembers one key per distinct value, so memory grows with the number of distinct keys.
 *
 * @param v - Any iterable.
 * @param key - Receives the item and its index.
 * @example
 * ```ts
 * [...Iter.uniqueBy(["apple", "avocado", "banana"], s => s[0])]; // ["apple", "banana"]
 * ```
 * @category combinators
 */
export function* uniqueBy<T, K>(
  v: Iterable<T>, key: (item: T, index: number) => K,
): Generator<T> {
  const seen = new Set<K>();
  let i = 0;
  for (const item of v) {
    const k = guard("Iter.uniqueBy", () => key(item, i++));
    if (seen.has(k)) continue;
    seen.add(k);
    yield item;
  }
}

/**
 * Pair items from two iterables until either ends. The left source is read first, so it can be
 * read one item further than the right.
 *
 * @param v - The left iterable.
 * @param other - The right iterable.
 * @param f - Combines one item from each side.
 * @example
 * ```ts
 * [...Iter.zipWith([1, 2, 3], ["a", "b"], (n, s) => s + n)]; // ["a1", "b2"]
 * ```
 * @category combinators
 */
export function* zipWith<T, U, R>(
  v: Iterable<T>, other: Iterable<U>, f: (a: T, b: U, index: number) => R,
): Generator<R> {
  const right = other[Symbol.iterator]();
  let done = false;
  let i = 0;
  try {
    for (const a of v) {
      const b = right.next();
      if (b.done) {
        done = true;
        return;
      }
      yield guard("Iter.zipWith", () => f(a, b.value, i++));
    }
  } finally {
    if (!done) right.return?.();
  }
}
