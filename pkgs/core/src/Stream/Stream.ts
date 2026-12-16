/**
 * Transform and collect sync or async iterables, decode UTF-8 chunks and split lines.
 *
 * @example
 * ```ts
 * import { Stream } from "modus.ts";
 *
 * const values = Stream.Iter.ok([1, 2]);
 * Stream.Iter.collectResult(values); // Ok([1, 2])
 * ```
 * @module
 */
/** Transform synchronous iterables and collect successes or partition failures. */
export * as Iter from "./Iter.ts";
/** Transform, combine and collect asynchronous streams and handle per-item failures. */
export * as AsyncIter from "./AsyncIter.ts";
/** Decode UTF-8 chunks incrementally and split text streams into lines. */
export * as TextStream from "./TextStream.ts";
