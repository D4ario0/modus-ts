/** Calculate the non-negative amount to add to a sum to reach a multiple of a
 * modulus. `moduloComplement` returns a `Result` and validates that the inputs
 * are safe integers and the modulus is positive.
 * @module
 */
import { Result } from "modus-ts";
import { type InvalidNumberError, isSafeInteger } from "modus-ts/num";
import { invalid } from "./internal/number.ts";

/**
 * Smallest non-negative integer to add to sum to reach a multiple of modulus.
 * Both operands must be safe integers and the modulus must be positive.
 *
 * @param sum - Safe integer of either sign.
 * @param modulus - Positive safe integer.
 * @returns `Ok` with the amount to add, zero for an exact multiple. Invalid inputs give `Err`.
 * @example
 * ```ts
 * Checksum.moduloComplement(27, 10).unwrap(); // 3
 * ```
 * @category arithmetic
 */
export const moduloComplement = (sum: number, modulus: number): Result<number, InvalidNumberError> => {
  if (!isSafeInteger(sum)) return invalid("sum", sum, "a safe integer");
  if (!isSafeInteger(modulus) || modulus <= 0)
    return invalid("modulus", modulus, "a positive safe integer");
  const remainder = sum % modulus;
  if (remainder === 0) return Result.ok(0);
  return Result.ok(remainder < 0 ? -remainder : modulus - remainder);
};
