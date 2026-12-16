/**
 * Assert Result outcomes and extract values or errors in Node.js tests.
 *
 * @example
 * ```ts
 * import { Result } from "modus.ts";
 *
 * import { assertOk } from "modus.ts/testing";
 * assertOk(Result.ok(42), 42); // passes
 * ```
 * @module
 */
import { deepStrictEqual, fail } from "node:assert/strict";
import { inspect } from "node:util";
import type { Result } from "../Result/Result.ts";

type Outcome = Result<any, any>;

/**
 * Assert success and, if supplied, deep-compare the value (including explicit undefined).
 *
 * @throws `AssertionError` if the result has the wrong variant or the expected payload differs.
 *
 * @category assertions
 */
export function assertOk<R extends Outcome>(
  result: R,
  expected?: Result.InferValue<R>,
): asserts result is R & { readonly ok: true } {
  if (!result.ok) fail(`Expected Ok, received Error: ${inspect(result.error)}`);
  if (arguments.length > 1) deepStrictEqual(result.value, expected);
}

/**
 * Assert failure and, if supplied, deep-compare the error.
 *
 * @throws `AssertionError` if the result has the wrong variant or the expected payload differs.
 *
 * @category assertions
 */
export function assertError<R extends Outcome>(
  result: R,
  expected?: Result.InferError<R>,
): asserts result is R & { readonly ok: false } {
  if (result.ok) fail(`Expected Error, received Ok: ${inspect(result.value)}`);
  if (arguments.length > 1) deepStrictEqual(result.error, expected);
}

/**
 * Return the success value or fail the test with the unexpected error.
 *
 * @throws `AssertionError` if the result has the wrong variant.
 *
 * @category assertions
 */
export function unwrap<R extends Outcome>(result: R): Result.InferValue<R> {
  assertOk(result);
  return result.value;
}

/**
 * Return the error or fail the test with the unexpected success value.
 *
 * @throws `AssertionError` if the result has the wrong variant.
 *
 * @category assertions
 */
export function unwrapError<R extends Outcome>(result: R): Result.InferError<R> {
  assertError(result);
  return result.error;
}
