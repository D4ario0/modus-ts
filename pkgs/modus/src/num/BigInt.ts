/**
 * Utilities for native bigint values. Use globalThis.BigInt for the native constructor when importing this namespace.
 *
 * @example
 * ```ts
 * import { BigInt } from "modus-ts";
 * BigInt.sqrt(17n).unwrap(); // 4n
 * ```
 * @module
 */
import { Result, TaggedError } from "../internal/result.ts";
import { guard } from "../internal/guard.ts";
import { gcd as factor, magnitude, order, quotient } from "./internal/arithmetic.ts";

/** Input does not use the supported numeric syntax.
 * @category errors
 */
export class ParseError extends TaggedError("BigInt.ParseError")<{ message: string }> {}

/** A denominator or divisor was zero.
 * @category errors
 */
export class DivisionByZeroError extends TaggedError("BigInt.DivisionByZeroError")<{ message: string }> {}

/** An operand is outside the operation's domain.
 * @category errors
 */
export class InvalidArgumentError extends TaggedError("BigInt.InvalidArgumentError")<{ message: string }> {}

/** The requested conversion or exact operation would lose precision.
 * @category errors
 */
export class PrecisionLossError extends TaggedError("BigInt.PrecisionLossError")<{ message: string }> {}

/** The result exceeds the supported size.
 * @category errors
 */
export class OverflowError extends TaggedError("BigInt.OverflowError")<{ message: string }> {}

const invalid = (message: string) => Result.err(new InvalidArgumentError({ message }));
const zero = () => Result.err(new DivisionByZeroError({ message: "Division by zero" }));
const loss = () => Result.err(new PrecisionLossError({ message: "Exact result is not representable" }));
const overflow = () => Result.err(new OverflowError({ message: "Result exceeds supported size" }));

/**
 * Recognize primitive bigints without coercion.
 *
 * @param v - Value to test.
 * @returns True when the input is a primitive bigint.
 * @example
 * ```ts
 * const x = 6n;
 * BigInt.isBigInt(x); // true
 * ```
 * @category predicates
 */
export const isBigInt = (v: unknown): v is bigint => typeof v === "bigint";

/**
 * Parse signed base-ten digits without whitespace, prefixes or exponents.
 *
 * @param v - Numeric text without surrounding whitespace.
 * @returns `Ok` with the parsed value or a typed error for invalid syntax or unsupported size.
 * @example
 * ```ts
 * BigInt.parse("9007199254740993").unwrap(); // 9007199254740993n
 * ```
 * @category construction
 */
export const parse = (v: string): Result<bigint, ParseError | OverflowError> => {
  if (!/^[+-]?\d+$/.test(v)) return Result.err(new ParseError({ message: "Expected decimal digits" }));
  try { return Result.ok(BigInt(v)); }
  catch (e) { if (e instanceof RangeError) return overflow(); throw e; }
};

/**
 * Convert only safe integer numbers.
 *
 * @param v - Safe integer.
 * @returns `Ok` with the converted value or InvalidArgumentError for unsupported input.
 * @example
 * ```ts
 * BigInt.fromNumber(42).unwrap(); // 42n
 * ```
 * @category construction
 */
export const fromNumber = (v: number): Result<bigint, InvalidArgumentError> =>
  Number.isSafeInteger(v) ? Result.ok(BigInt(v)) : invalid("Expected a safe integer");

/**
 * Reject values outside the safe integer range.
 *
 * @param v - Value to process.
 * @returns `Ok` with the converted number or PrecisionLossError.
 * @example
 * ```ts
 * const x = 6n;
 * BigInt.toNumber(x).unwrap(); // 6
 * ```
 * @category conversion
 */
export const toNumber = (v: bigint): Result<number, PrecisionLossError> =>
  Number.isSafeInteger(Number(v)) ? Result.ok(Number(v)) : loss();

/**
 * Format a signed base-ten integer.
 *
 * @param v - Value to process.
 * @returns The exact value as text.
 * @example
 * ```ts
 * const x = 6n;
 * BigInt.format(x); // "6"
 * ```
 * @category conversion
 */
export const format = (v: bigint) => String(v);

/**
 * Test divisibility by two.
 *
 * @param v - Value to test.
 * @returns True when the value is divisible by two.
 * @example
 * ```ts
 * const x = 6n;
 * BigInt.isEven(x); // true
 * ```
 * @category predicates
 */
export const isEven = (v: bigint) => v % 2n === 0n;
/**
 * Recognize odd integers of either sign.
 *
 * @param v - Value to test.
 * @returns True when the remainder modulo two is nonzero.
 * @example
 * ```ts
 * const x = 6n;
 * BigInt.isOdd(x); // false
 * ```
 * @category predicates
 */
export const isOdd = (v: bigint) => !isEven(v);
/**
 * Zero divisors always give false.
 *
 * @param v - Value to test.
 * @param divisor - Nonzero divisor.
 * @returns True when the divisor is nonzero and divides the input evenly.
 * @example
 * ```ts
 * const x = 6n;
 * const y = 2n;
 * BigInt.isMultipleOf(x, y); // true
 * ```
 * @category predicates
 */
export const isMultipleOf = (v: bigint, divisor: bigint) => divisor !== 0n && v % divisor === 0n;
/**
 * Includes one and excludes zero.
 *
 * @param v - Value to test.
 * @returns True when the input is a positive integer power of two.
 * @example
 * ```ts
 * const x = 6n;
 * BigInt.isPowerOfTwo(x); // false
 * ```
 * @category predicates
 */
export const isPowerOfTwo = (v: bigint) => v > 0n && (v & (v - 1n)) === 0n;
/**
 * Ascending numeric comparison.
 *
 * @param a - First operand.
 * @param b - Second operand.
 * @returns -1 for less, 0 for equal or 1 for greater.
 * @example
 * ```ts
 * const x = 6n;
 * const y = 2n;
 * BigInt.compare(x, y); // 1
 * ```
 * @category comparison
 */
export const compare = order;

/**
 * Test whether the value is zero.
 *
 * @param v - Value to test.
 * @returns True when the value equals zero.
 * @example
 * ```ts
 * const x = 6n;
 * BigInt.isZero(x); // false
 * ```
 * @category predicates
 */
export const isZero = (v: bigint): boolean => v === 0n;

/**
 * Test whether the value is positive.
 *
 * @param v - Value to test.
 * @returns True when the value is strictly positive.
 * @example
 * ```ts
 * const x = 6n;
 * BigInt.isPositive(x); // true
 * ```
 * @category predicates
 */
export const isPositive = (v: bigint): boolean => v > 0n;

/**
 * Test whether the value is negative.
 *
 * @param v - Value to test.
 * @returns True when the value is strictly negative.
 * @example
 * ```ts
 * const x = 6n;
 * BigInt.isNegative(x); // false
 * ```
 * @category predicates
 */
export const isNegative = (v: bigint): boolean => v < 0n;

/**
 * Inclusive range test. Reversed bounds give false.
 *
 * @param v - Value to test.
 * @param bounds - Inclusive min and max bounds.
 * @returns True when both inclusive comparisons hold.
 * @example
 * ```ts
 * const x = 6n;
 * const y = 2n;
 * BigInt.isBetween(x, { min: y, max: x }); // true
 * ```
 * @category predicates
 */
export const isBetween = (v: bigint, { min, max }: { min: bigint; max: bigint }): boolean =>
  compare(v, min) >= 0 && compare(v, max) <= 0;

/**
 * Return the smaller value, preferring the first on ties.
 *
 * @param v - First operand.
 * @param other - Second operand.
 * @returns The smaller operand.
 * @example
 * ```ts
 * const x = 6n;
 * const y = 2n;
 * BigInt.min(x, y); // 2n
 * ```
 * @category comparison
 */
export const min = (v: bigint, other: bigint): bigint => compare(v, other) <= 0 ? v : other;

/**
 * Return the larger value, preferring the first on ties.
 *
 * @param v - First operand.
 * @param other - Second operand.
 * @returns The larger operand.
 * @example
 * ```ts
 * const x = 6n;
 * const y = 2n;
 * BigInt.max(x, y); // 6n
 * ```
 * @category comparison
 */
export const max = (v: bigint, other: bigint): bigint => compare(v, other) >= 0 ? v : other;

/**
 * Restrict a value to an inclusive interval. Reversed bounds give InvalidArgumentError.
 *
 * @param v - Value to process.
 * @param bounds - Inclusive min and max bounds.
 * @returns `Ok` with the constrained value or InvalidArgumentError for reversed bounds.
 * @example
 * ```ts
 * const x = 6n;
 * const y = 2n;
 * BigInt.clamp(x, { min: y, max: y }).unwrap(); // 2n
 * ```
 * @category comparison
 */
export const clamp = (v: bigint, bounds: { min: bigint; max: bigint }): Result<bigint, InvalidArgumentError> =>
  compare(bounds.min, bounds.max) > 0 ? invalid("Reversed bounds") : Result.ok(max(bounds.min, min(v, bounds.max)));

/**
 * Return the non-negative magnitude.
 *
 * @param v - Value to process.
 * @returns The magnitude.
 * @example
 * ```ts
 * const x = -6n;
 * BigInt.abs(x); // 6n
 * ```
 * @category arithmetic
 */
export const abs = (v: bigint) => magnitude(v);
/**
 * Return -1, 0 or 1 according to the sign.
 *
 * @param v - Value to process.
 * @returns -1, 0 or 1 as a JavaScript number.
 * @example
 * ```ts
 * const x = 6n;
 * BigInt.sign(x); // 1
 * ```
 * @category comparison
 */
export const sign = (v: bigint) => order(v, 0n);

/**
 * Integer division truncating toward zero.
 *
 * @param v - Value to process.
 * @param divisor - Nonzero divisor.
 * @returns `Ok` with the quotient or DivisionByZeroError for a zero divisor.
 * @example
 * ```ts
 * const x = 6n;
 * const y = 2n;
 * BigInt.divide(x, y).unwrap(); // 3n
 * ```
 * @category arithmetic
 */
export const divide = (v: bigint, divisor: bigint) => divisor ? Result.ok(v / divisor) : zero();

/**
 * Divide non-negative integers and round ties upward.
 *
 * @param numerator - Non-negative dividend.
 * @param denominator - Positive divisor.
 * @returns `Ok` with the rounded quotient or an error for negative inputs or a zero divisor.
 * @example
 * ```ts
 * BigInt.divideRoundHalfCeil(5n, 2n).unwrap(); // 3n
 * ```
 * @category rounding
 */
export const divideRoundHalfCeil = (numerator: bigint, denominator: bigint) => {
  if (!denominator) return zero();
  if (numerator < 0n || denominator < 0n) return invalid("Expected non-negative operands");
  return Result.ok(quotient(numerator, denominator, "halfCeil")!);
};

/**
 * Return the signed remainder after truncating division.
 *
 * @param v - Value to process.
 * @param divisor - Nonzero divisor.
 * @returns `Ok` with the signed residue or DivisionByZeroError.
 * @example
 * ```ts
 * const x = -7n;
 * const y = 3n;
 * BigInt.remainder(x, y).unwrap(); // -1n
 * ```
 * @category arithmetic
 */
export const remainder = (v: bigint, divisor: bigint) => divisor ? Result.ok(v % divisor) : zero();

/**
 * Return the non-negative residue below a positive modulus.
 *
 * @param v - Value to process.
 * @param modulus - Strictly positive modulus.
 * @returns `Ok` with the non-negative residue or an error for a non-positive modulus.
 * @example
 * ```ts
 * const x = -7n;
 * const y = 3n;
 * BigInt.modulo(x, y).unwrap(); // 2n
 * ```
 * @category arithmetic
 */
export const modulo = (v: bigint, modulus: bigint) => {
  if (!modulus) return zero();
  if (modulus < 0n) return invalid("Expected a positive modulus");
  const r = v % modulus;
  return Result.ok(r < 0n ? r + modulus : r);
};

/**
 * Smallest non-negative amount needed to reach a multiple.
 *
 * @param sum - Current total.
 * @param modulus - Strictly positive modulus.
 * @returns `Ok` with the complement or an error for a non-positive modulus.
 * @example
 * ```ts
 * const x = -7n;
 * const y = 3n;
 * BigInt.moduloComplement(x, y).unwrap(); // 1n
 * ```
 * @category arithmetic
 */
export const moduloComplement = (sum: bigint, modulus: bigint) => modulo(-sum, modulus);

/**
 * Non-negative greatest common divisor, including gcd(0, 0) = 0.
 *
 * @param v - First operand.
 * @param other - Second operand.
 * @returns The non-negative greatest common divisor.
 * @example
 * ```ts
 * const x = 6n;
 * const y = 2n;
 * BigInt.gcd(x, y); // 2n
 * ```
 * @category arithmetic
 */
export const gcd = (v: bigint, other: bigint) => factor(v, other);

function checked(fn: () => bigint): Result<bigint, OverflowError> {
  try { return Result.ok(fn()); }
  catch (e) { if (e instanceof RangeError) return overflow(); throw e; }
}

/**
 * Least common multiple, zero when either operand is zero.
 *
 * @param v - First operand.
 * @param other - Second operand.
 * @returns `Ok` with the non-negative least common multiple.
 * @example
 * ```ts
 * const x = 6n;
 * const y = 2n;
 * BigInt.lcm(x, y).unwrap(); // 6n
 * ```
 * @category arithmetic
 */
export const lcm = (v: bigint, other: bigint) =>
  checked(() => v && other ? magnitude(v / factor(v, other) * other) : 0n);

/**
 * Integer square root rounded down, using Newton iteration.
 *
 * @param v - Value to process.
 * @returns `Ok` with the integer root or InvalidArgumentError for a negative input.
 * @example
 * ```ts
 * const x = 6n;
 * BigInt.sqrt(x).unwrap(); // 2n
 * ```
 * @category arithmetic
 */
export const sqrt = (v: bigint) => {
  if (v < 0n) return invalid("Expected a non-negative integer");
  if (v < 2n) return Result.ok(v);
  let x = 1n << BigInt(Math.ceil(v.toString(2).length / 2));
  for (;;) {
    const next = (x + v / x) >> 1n;
    if (next >= x) return Result.ok(x);
    x = next;
  }
};

/**
 * Raise an integer to a non-negative bigint power. Zero to the zeroth power is one.
 *
 * @param v - Value to process.
 * @param exponent - Integer exponent.
 * @returns `Ok` with the power or a typed error for unsupported exponents or results.
 * @example
 * ```ts
 * const x = 6n;
 * BigInt.pow(x, 2n).unwrap(); // 36n
 * ```
 * @category arithmetic
 */
export const pow = (v: bigint, exponent: bigint) =>
  exponent < 0n ? invalid("Expected a non-negative exponent") : checked(() => v ** exponent);

/**
 * Smallest power of two at least as large as a positive input.
 *
 * @param v - Value to process.
 * @returns A power of two or an error for invalid input or overflow.
 * @example
 * ```ts
 * const x = 6n;
 * BigInt.nextPow2(x).unwrap(); // 8n
 * ```
 * @category arithmetic
 */
export const nextPow2 = (v: bigint) => v <= 0n ? invalid("Expected a positive integer") :
  checked(() => v === 1n ? 1n : 1n << BigInt((v - 1n).toString(2).length));

/**
 * Add an iterable once. Empty input gives zero.
 *
 * @param values - Values to consume in iteration order.
 * @returns The total, starting at zero.
 * @throws RangeError if the result exceeds the runtime bigint size limit.
 * @example
 * ```ts
 * const x = 6n;
 * const y = 2n;
 * BigInt.sum([x, y]); // 8n
 * ```
 * @category aggregation
 */
export const sum = (values: Iterable<bigint>): bigint => {
  let total = 0n;
  for (const v of values) total += v;
  return total;
};

/**
 * Sum a bigint projection. A thrown callback becomes a Panic.
 *
 * @param items - Items to consume in iteration order.
 * @param valueOf - Extracts a numeric value from each item.
 * @returns The sum of the projected values, starting at zero.
 * @throws A `Panic` if the projection throws.
 * @throws RangeError if the result exceeds the runtime bigint size limit.
 * @example
 * ```ts
 * const x = 6n;
 * const y = 2n;
 * BigInt.sumBy([x, y], item => item); // 8n
 * ```
 * @category aggregation
 */
export const sumBy = <T>(items: Iterable<T>, valueOf: (item: T) => bigint): bigint => {
  let total = 0n;
  for (const item of items) total += guard("BigInt.sumBy", () => valueOf(item));
  return total;
};

/**
 * Multiply an iterable once. Empty input gives one.
 *
 * @param values - Values to consume in iteration order.
 * @returns The cumulative product, starting at one.
 * @throws RangeError if the result exceeds the runtime bigint size limit.
 * @example
 * ```ts
 * const x = 6n;
 * const y = 2n;
 * BigInt.product([x, y]); // 12n
 * ```
 * @category aggregation
 */
export const product = (values: Iterable<bigint>): bigint => {
  let total = 1n;
  for (const v of values) total *= v;
  return total;
};
