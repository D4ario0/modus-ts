/**
 * Distinguish malformed numbers, invalid arguments, division by zero and insufficient data using `MathError.kind`.
 *
 * @module
 */
import { TaggedError } from "modus.ts/Result";

/**
 * An operation could not produce a result for its input.
 *
 * - `DivisionByZero`: the divisor was zero.
 * - `Parse`: text was not a valid number.
 * - `InvalidInput`: an argument was outside its domain, such as a non-finite number or a bad scale.
 * - `EmptyInput`: the operation received fewer values than required.
 *
 * @category errors
 */
export class MathError extends /* @__PURE__ */ TaggedError("Math.MathError")<{
  kind: "DivisionByZero" | "Parse" | "InvalidInput" | "EmptyInput";
  message: string;
}> {}
