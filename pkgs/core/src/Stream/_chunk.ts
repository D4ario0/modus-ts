import { isSafeInteger } from "../Num/Num.ts";
import { Result, TaggedError } from "../Result/Result.ts";

/**
 * The requested batch size is not a positive safe integer.
 *
 * @category errors
 */
export class InvalidChunkSize extends /* @__PURE__ */ TaggedError("Stream.InvalidChunkSize")<{ size: number }> {}

/** Validate before constructing a generator or pulling the first item. */
export function chunkSize(size: number): Result<number, InvalidChunkSize> {
  return isSafeInteger(size) && size > 0
    ? Result.ok(size)
    : Result.error(new InvalidChunkSize({ size }));
}
