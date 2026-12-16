/** Node.js test assertions for Result. Import from `modus.ts/testing`. */
import { deepStrictEqual, fail } from "node:assert/strict";
import { inspect } from "node:util";
import type { Result } from "../Result/Result.ts";

type Outcome = Result<any, any>;

/** Assert success and, if supplied, deep-compare the value (including explicit undefined). */
export function assertOk<R extends Outcome>(
  result: R,
  expected?: Result.InferValue<R>,
): asserts result is R & { readonly ok: true } {
  if (!result.ok) fail(`Expected Ok, received Error: ${inspect(result.error)}`);
  if (arguments.length > 1) deepStrictEqual(result.value, expected);
}

/** Assert failure and, if supplied, deep-compare the error. */
export function assertError<R extends Outcome>(
  result: R,
  expected?: Result.InferError<R>,
): asserts result is R & { readonly ok: false } {
  if (result.ok) fail(`Expected Error, received Ok: ${inspect(result.value)}`);
  if (arguments.length > 1) deepStrictEqual(result.error, expected);
}

/** Return the success value or fail the test with the unexpected error. */
export function unwrap<R extends Outcome>(result: R): Result.InferValue<R> {
  assertOk(result);
  return result.value;
}

/** Return the error or fail the test with the unexpected success value. */
export function unwrapError<R extends Outcome>(result: R): Result.InferError<R> {
  assertError(result);
  return result.error;
}
