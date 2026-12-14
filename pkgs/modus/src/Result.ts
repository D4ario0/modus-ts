/**
 * A Result holds either a success value or a recoverable error.
 * Both import paths share the same better-result runtime.
 *
 * ```ts
 * import { Result } from "modus-ts/result";
 *
 * const double = (n: Result<number, string>) => n.map(value => value * 2);
 * double(Result.ok(3)).unwrapOr(0); // 6
 * double(Result.err("missing")).unwrapOr(0); // 0
 * ```
 *
 * @module
 */
export { Result, TaggedError, Panic, isPanic, matchError, matchErrorPartial } from "./internal/result.ts";
