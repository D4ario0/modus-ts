/**
 * Immutable decimal values. The value is coefficient times ten raised to the negative scale. Scales range from -10,000 to 10,000.
 *
 * @example
 * ```ts
 * import { BigDecimal } from "modus-ts";
 * const third = BigDecimal.divide(BigDecimal.fromBigInt(1n), BigDecimal.fromBigInt(3n),
 *   { scale: 2, roundingMode: "halfEven" }).unwrap();
 * BigDecimal.format(third); // "0.33"
 * ```
 * @module
 */
import { Result, TaggedError } from "../internal/result.ts";
import { guard } from "../internal/guard.ts";
import { gcd as factor, magnitude, order, quotient, binary, exactNumber, ten, type RoundingMode } from "./internal/arithmetic.ts";
export type { RoundingMode } from "./internal/arithmetic.ts";

/** Input does not use the supported numeric syntax.
 * @category errors
 */
export class ParseError extends TaggedError("BigDecimal.ParseError")<{ message: string }> {}

/** A denominator or divisor was zero.
 * @category errors
 */
export class DivisionByZeroError extends TaggedError("BigDecimal.DivisionByZeroError")<{ message: string }> {}

/** An operand is outside the operation's domain.
 * @category errors
 */
export class InvalidArgumentError extends TaggedError("BigDecimal.InvalidArgumentError")<{ message: string }> {}

/** The requested conversion or exact operation would lose precision.
 * @category errors
 */
export class PrecisionLossError extends TaggedError("BigDecimal.PrecisionLossError")<{ message: string }> {}

/** The result exceeds the supported size.
 * @category errors
 */
export class OverflowError extends TaggedError("BigDecimal.OverflowError")<{ message: string }> {}

/** The decimal scale must be an integer between -10,000 and 10,000.
 * @category errors
 */
export class InvalidScaleError extends TaggedError("BigDecimal.InvalidScaleError")<{ message: string }> {}

const invalid = (message: string) => Result.err(new InvalidArgumentError({ message }));
const zero = () => Result.err(new DivisionByZeroError({ message: "Division by zero" }));
const loss = () => Result.err(new PrecisionLossError({ message: "Exact result is not representable" }));
const overflow = () => Result.err(new OverflowError({ message: "Result exceeds supported size" }));
const badScale = () => Result.err(new InvalidScaleError({ message: "Expected an integer scale from -10000 to 10000" }));

/** A validated coefficient multiplied by ten to the negative scale. */
export interface BigDecimal {
  /** Signed integer before applying the decimal scale. */
  readonly coefficient: bigint;
  /** Signed count of places to the right of the decimal point. */
  readonly scale: number;
  readonly [brand]: true;
}
declare const brand: unique symbol;

const instances = new WeakSet<object>();
const create = (coefficient: bigint, scale: number): BigDecimal => {
  const v = Object.freeze({ coefficient, scale: scale || 0 }) as BigDecimal;
  instances.add(v);
  return v;
};

/** Target scale and explicit policy for discarded digits. */
export interface DivisionOptions {
  /** Signed count of places to the right of the decimal point. */
  readonly scale: number;
  /** Policy applied when the exact quotient falls between two units. */
  readonly roundingMode: RoundingMode;
}

const valid = (scale: number) => Number.isInteger(scale) && Math.abs(scale) <= 10000;
const at = (v: BigDecimal, scale: number) => v.coefficient * ten(scale - v.scale);
function align(v: BigDecimal, other: BigDecimal) {
  const scale = Math.max(v.scale, other.scale);
  return { a: at(v, scale), b: at(other, scale), scale };
}

/**
 * Recognize immutable values created by this module.
 *
 * @param v - Value to test.
 * @returns True when the input was created by BigDecimal.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * BigDecimal.isBigDecimal(x); // true
 * ```
 * @category predicates
 */
export const isBigDecimal = (v: unknown): v is BigDecimal =>
  typeof v === "object" && v !== null && instances.has(v);

/**
 * Construct a decimal with a signed integer scale from -10000 through 10000.
 *
 * @param coefficient - Signed integer coefficient.
 * @param scale - Decimal places, from -10,000 to 10,000. Negative scales represent powers of ten. Defaults to zero.
 * @returns A validated immutable value or a typed construction error.
 * @example
 * ```ts
 * BigDecimal.format(BigDecimal.make(115n, 2).unwrap()); // "1.15"
 * ```
 * @category construction
 */
export const make = (coefficient: bigint, scale = 0): Result<BigDecimal, InvalidScaleError> =>
  valid(scale) ? Result.ok(create(coefficient, scale)) : badScale();

/**
 * Interpret an integer as scaled units, preserving trailing fractional zeros.
 *
 * @param coefficient - Signed integer coefficient.
 * @param scale - Decimal places, from -10,000 to 10,000. Negative scales represent powers of ten. Defaults to zero.
 * @returns A decimal or InvalidScaleError.
 * @example
 * ```ts
 * BigDecimal.format(BigDecimal.fromScaled(115n, 2).unwrap()); // "1.15"
 * ```
 * @category construction
 */
export const fromScaled = make;

/**
 * Construct a decimal with scale zero.
 *
 * @param v - Integer to represent exactly.
 * @returns The exact integer in the target representation.
 * @example
 * ```ts
 * BigDecimal.format(BigDecimal.fromBigInt(42n)); // "42"
 * ```
 * @category construction
 */
export const fromBigInt = (v: bigint) => create(v, 0);

/**
 * Convert a finite binary64 number exactly. Use parse for decimal literals such as "0.1".
 *
 * @param v - Finite JavaScript number. The original binary value is preserved exactly.
 * @returns `Ok` with the converted value or InvalidArgumentError for unsupported input.
 * @example
 * ```ts
 * BigDecimal.format(BigDecimal.fromNumber(0.5).unwrap()); // "0.5"
 * BigDecimal.equals(BigDecimal.fromNumber(0.1).unwrap(), BigDecimal.parse("0.1").unwrap()); // false
 * ```
 * @category construction
 */
export const fromNumber = (v: number) => {
  if (!Number.isFinite(v)) return invalid("Expected a finite number");
  const { n, power } = binary(v);
  return Result.ok(power >= 0 ? create(n << BigInt(power), 0) : create(n * 5n ** BigInt(-power), -power));
};

/**
 * Parse signed decimal or scientific notation without whitespace. Preserve the resulting scale.
 *
 * @param v - Numeric text without surrounding whitespace.
 * @returns `Ok` with the parsed value or a typed error for invalid syntax or unsupported size.
 * @example
 * ```ts
 * BigDecimal.format(BigDecimal.parse("1.20").unwrap()); // "1.20"
 * ```
 * @category construction
 */
export const parse = (v: string): Result<BigDecimal, ParseError | InvalidScaleError | OverflowError> => {
  const m = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:[eE]([+-]?\d+))?$/.exec(v);
  if (!m) return Result.err(new ParseError({ message: "Expected decimal text" }));
  const fraction = m[3] ?? m[4] ?? "";
  const scale = fraction.length - Number(m[5] ?? 0);
  if (!valid(scale)) return badScale();
  try { return Result.ok(create(BigInt(m[1] + (m[2] ?? "") + fraction), scale)); }
  catch (e) { if (e instanceof RangeError) return overflow(); throw e; }
};

/**
 * Plain decimal text retaining trailing fractional zeros.
 *
 * @param v - Value to process.
 * @returns The exact value as text.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * BigDecimal.format(x); // "6"
 * ```
 * @category conversion
 */
export const format = (v: BigDecimal) => {
  const { coefficient: c, scale } = v;
  if (scale <= 0) return c ? String(c) + "0".repeat(-scale) : "0";
  const digits = String(magnitude(c)).padStart(scale + 1, "0");
  return (c < 0n ? "-" : "") + digits.slice(0, -scale) + "." + digits.slice(-scale);
};

/**
 * Scientific notation with one digit before the point.
 *
 * @param v - Value to process.
 * @returns The exact value in scientific notation.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * BigDecimal.toExponential(x); // "6e+0"
 * ```
 * @category conversion
 */
export const toExponential = (v: BigDecimal) => {
  const digits = String(magnitude(v.coefficient));
  const exponent = digits.length - 1 - v.scale;
  const fraction = digits.length > 1 ? "." + digits.slice(1) : "";
  return (v.coefficient < 0n ? "-" : "") + digits[0] + fraction + "e" + (exponent >= 0 ? "+" : "") + exponent;
};

/**
 * Convert only when a finite binary64 number represents the value exactly.
 *
 * @param v - Value to process.
 * @returns `Ok` with the converted number or PrecisionLossError.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * BigDecimal.toNumber(x).unwrap(); // 6
 * ```
 * @category conversion
 */
export const toNumber = (v: BigDecimal) => {
  const n = exactNumber(at(v, Math.max(0, v.scale)), ten(Math.max(0, v.scale)));
  return n === undefined ? loss() : Result.ok(n);
};

/**
 * Convert to integer units at a target scale. Require a rounding mode for inexact conversions.
 *
 * @param v - Value to process.
 * @param scale - Decimal places, from -10,000 to 10,000. Negative scales represent powers of ten.
 * @param mode - Rounding rule for discarded digits.
 * @returns Integer units or a scale or precision error.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * BigDecimal.toScaled(x, 2).unwrap(); // 600n
 * ```
 * @category conversion
 */
export const toScaled = (v: BigDecimal, scale: number, mode?: RoundingMode): Result<bigint, InvalidScaleError | PrecisionLossError> => {
  if (!valid(scale)) return badScale();
  const n = scale >= v.scale ? at(v, scale) : quotient(v.coefficient, ten(v.scale - scale), mode);
  return n === undefined ? loss() : Result.ok(n);
};

/**
 * Convert to an integer, rejecting fractional values unless a mode is supplied.
 *
 * @param v - Value to process.
 * @param mode - Rounding rule for discarded digits.
 * @returns An integer or PrecisionLossError if rounding is required but no mode was supplied.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * BigDecimal.toBigInt(x).unwrap(); // 6n
 * ```
 * @category conversion
 */
export const toBigInt = (v: BigDecimal, mode?: RoundingMode) => toScaled(v, 0, mode);

/**
 * Change scale exactly unless a rounding mode is provided.
 *
 * @param v - Value to process.
 * @param scale - Decimal places, from -10,000 to 10,000. Negative scales represent powers of ten.
 * @param mode - Rounding rule for discarded digits.
 * @returns `Ok` with the decimal at the requested scale or a scale or precision error.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * BigDecimal.format(BigDecimal.rescale(x, 2).unwrap()); // "6.00"
 * ```
 * @category rounding
 */
export const rescale = (v: BigDecimal, scale: number, mode?: RoundingMode) =>
  toScaled(v, scale, mode).map(n => create(n, scale));

/**
 * Render a non-negative number of fractional digits. Inexact formatting requires a mode.
 *
 * @param v - Value to process.
 * @param scale - Fractional digits from 0 through 10,000.
 * @param mode - Rounding rule for discarded digits.
 * @returns Fixed-point text or a scale or precision error.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * BigDecimal.formatFixed(x, 2).unwrap(); // "6.00"
 * ```
 * @category conversion
 */
export const formatFixed = (v: BigDecimal, scale: number, mode?: RoundingMode) =>
  scale < 0 ? badScale() : rescale(v, scale, mode).map(format);

/**
 * Remove trailing coefficient zeros down to the minimum scale. Zero uses scale zero.
 *
 * @param v - Value to process.
 * @returns An equivalent decimal with redundant trailing zeros removed.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6.000").unwrap();
 * BigDecimal.format(BigDecimal.normalize(x)); // "6"
 * ```
 * @category rounding
 */
export const normalize = (v: BigDecimal) => {
  if (!v.coefficient) return fromBigInt(0n);
  const digits = String(v.coefficient);
  let count = 0;
  while (count < v.scale + 10000 && digits[digits.length - count - 1] === "0") count++;
  return create(v.coefficient / ten(count), v.scale - count);
};

/**
 * Test whether the decimal has no fractional part.
 *
 * @param v - Value to test.
 * @returns True when the value has no fractional part.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * BigDecimal.isInteger(x); // true
 * ```
 * @category predicates
 */
export const isInteger = (v: BigDecimal) => v.scale <= 0 || v.coefficient % ten(v.scale) === 0n;
/**
 * Compare numeric values irrespective of scale.
 *
 * @param v - First operand.
 * @param other - Second operand.
 * @returns -1 for less, 0 for equal or 1 for greater.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * const y = BigDecimal.parse("2").unwrap();
 * BigDecimal.compare(x, y); // 1
 * ```
 * @category comparison
 */
export const compare = (v: BigDecimal, other: BigDecimal) => {
  const { a, b } = align(v, other);
  return order(a, b);
};
/**
 * Numeric equality ignores trailing fractional zeros.
 *
 * @param v - First operand.
 * @param other - Second operand.
 * @returns True when the values are numerically equal.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * const y = BigDecimal.parse("2").unwrap();
 * BigDecimal.equals(x, y); // false
 * ```
 * @category comparison
 */
export const equals = (v: BigDecimal, other: BigDecimal) => compare(v, other) === 0;

/**
 * Test whether the value is zero.
 *
 * @param v - Value to test.
 * @returns True when the value equals zero.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * BigDecimal.isZero(x); // false
 * ```
 * @category predicates
 */
export const isZero = (v: BigDecimal): boolean => v.coefficient === 0n;

/**
 * Test whether the value is positive.
 *
 * @param v - Value to test.
 * @returns True when the value is strictly positive.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * BigDecimal.isPositive(x); // true
 * ```
 * @category predicates
 */
export const isPositive = (v: BigDecimal): boolean => v.coefficient > 0n;

/**
 * Test whether the value is negative.
 *
 * @param v - Value to test.
 * @returns True when the value is strictly negative.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * BigDecimal.isNegative(x); // false
 * ```
 * @category predicates
 */
export const isNegative = (v: BigDecimal): boolean => v.coefficient < 0n;

/**
 * Inclusive range test. Reversed bounds give false.
 *
 * @param v - Value to test.
 * @param bounds - Inclusive min and max bounds.
 * @returns True when both inclusive comparisons hold.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * const y = BigDecimal.parse("2").unwrap();
 * BigDecimal.isBetween(x, { min: y, max: x }); // true
 * ```
 * @category predicates
 */
export const isBetween = (v: BigDecimal, { min, max }: { min: BigDecimal; max: BigDecimal }): boolean =>
  compare(v, min) >= 0 && compare(v, max) <= 0;

/**
 * Return the smaller value, preferring the first on ties.
 *
 * @param v - First operand.
 * @param other - Second operand.
 * @returns The smaller operand.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * const y = BigDecimal.parse("2").unwrap();
 * BigDecimal.format(BigDecimal.min(x, y)); // "2"
 * ```
 * @category comparison
 */
export const min = (v: BigDecimal, other: BigDecimal): BigDecimal => compare(v, other) <= 0 ? v : other;

/**
 * Return the larger value, preferring the first on ties.
 *
 * @param v - First operand.
 * @param other - Second operand.
 * @returns The larger operand.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * const y = BigDecimal.parse("2").unwrap();
 * BigDecimal.format(BigDecimal.max(x, y)); // "6"
 * ```
 * @category comparison
 */
export const max = (v: BigDecimal, other: BigDecimal): BigDecimal => compare(v, other) >= 0 ? v : other;

/**
 * Restrict a value to an inclusive interval. Reversed bounds give InvalidArgumentError.
 *
 * @param v - Value to process.
 * @param bounds - Inclusive min and max bounds.
 * @returns `Ok` with the constrained value or InvalidArgumentError for reversed bounds.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * const y = BigDecimal.parse("2").unwrap();
 * BigDecimal.format(BigDecimal.clamp(x, { min: y, max: y }).unwrap()); // "2"
 * ```
 * @category comparison
 */
export const clamp = (v: BigDecimal, bounds: { min: BigDecimal; max: BigDecimal }): Result<BigDecimal, InvalidArgumentError> =>
  compare(bounds.min, bounds.max) > 0 ? invalid("Reversed bounds") : Result.ok(max(bounds.min, min(v, bounds.max)));

/**
 * Add exactly, preserving the larger scale.
 *
 * @param v - First operand.
 * @param other - Second operand.
 * @returns The exact sum.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * const y = BigDecimal.parse("2").unwrap();
 * BigDecimal.format(BigDecimal.add(x, y)); // "8"
 * ```
 * @category arithmetic
 */
export const add = (v: BigDecimal, other: BigDecimal) => {
  const { a, b, scale } = align(v, other);
  return create(a + b, scale);
};
/**
 * Subtract exactly, preserving the larger scale.
 *
 * @param v - First operand.
 * @param other - Second operand.
 * @returns The exact difference.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * const y = BigDecimal.parse("2").unwrap();
 * BigDecimal.format(BigDecimal.subtract(x, y)); // "4"
 * ```
 * @category arithmetic
 */
export const subtract = (v: BigDecimal, other: BigDecimal) => {
  const { a, b, scale } = align(v, other);
  return create(a - b, scale);
};
/**
 * Multiply coefficients and add scales. Reject an out-of-range result scale.
 *
 * @param v - First operand.
 * @param other - Second operand.
 * @returns `Ok` with the exact product within supported scale limits.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * const y = BigDecimal.parse("2").unwrap();
 * BigDecimal.format(BigDecimal.multiply(x, y).unwrap()); // "12"
 * ```
 * @category arithmetic
 */
export const multiply = (v: BigDecimal, other: BigDecimal) =>
  make(v.coefficient * other.coefficient, v.scale + other.scale);

/**
 * Divide exactly by default. Repeating quotients require a scale and rounding mode.
 *
 * @param v - Value to process.
 * @param divisor - Nonzero divisor.
 * @param options - Optional target scale and rounding mode. Omit for exact division.
 * @returns `Ok` with the quotient or a typed error for division by zero or unsupported precision.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * const y = BigDecimal.parse("2").unwrap();
 * BigDecimal.format(BigDecimal.divide(x, y).unwrap()); // "3"
 * ```
 * @category arithmetic
 */
export const divide = (v: BigDecimal, divisor: BigDecimal, options?: DivisionOptions):
  Result<BigDecimal, DivisionByZeroError | InvalidScaleError | PrecisionLossError> => {
  if (!divisor.coefficient) return zero();
  const { a, b } = align(v, divisor);
  if (options) {
    const { scale, roundingMode } = options;
    if (!valid(scale)) return badScale();
    const q = quotient(a * ten(Math.max(0, scale)), b * ten(Math.max(0, -scale)), roundingMode);
    return q === undefined ? loss() : Result.ok(create(q, scale));
  }
  // A reduced denominator terminates exactly when its only prime factors are 2 and 5.
  let d = magnitude(b) / factor(a, b);
  let twos = 0, fives = 0;
  while (d % 2n === 0n && twos <= 10000) { d /= 2n; twos++; }
  while (d % 5n === 0n && fives <= 10000) { d /= 5n; fives++; }
  const scale = Math.max(twos, fives);
  if (!valid(scale)) return badScale();
  if (d !== 1n) return loss();
  return Result.ok(create(a * ten(scale) / b, scale));
};

/**
 * Signed remainder of truncating division.
 *
 * @param v - Value to process.
 * @param divisor - Nonzero divisor.
 * @returns `Ok` with the signed residue or DivisionByZeroError.
 * @example
 * ```ts
 * const x = BigDecimal.parse("-0.7").unwrap();
 * const y = BigDecimal.parse("0.2").unwrap();
 * BigDecimal.format(BigDecimal.remainder(x, y).unwrap()); // "-0.1"
 * ```
 * @category arithmetic
 */
export const remainder = (v: BigDecimal, divisor: BigDecimal) => {
  const { a, b, scale } = align(v, divisor);
  return b ? Result.ok(create(a % b, scale)) : zero();
};
/**
 * Non-negative residue for a positive decimal modulus.
 *
 * @param v - Value to process.
 * @param modulus - Strictly positive modulus.
 * @returns `Ok` with the non-negative residue or an error for a non-positive modulus.
 * @example
 * ```ts
 * const x = BigDecimal.parse("-0.7").unwrap();
 * const y = BigDecimal.parse("0.2").unwrap();
 * BigDecimal.format(BigDecimal.modulo(x, y).unwrap()); // "0.1"
 * ```
 * @category arithmetic
 */
export const modulo = (v: BigDecimal, modulus: BigDecimal) => {
  const { a, b, scale } = align(v, modulus);
  if (!b) return zero();
  if (b < 0n) return invalid("Expected a positive modulus");
  const r = a % b;
  return Result.ok(create(r < 0n ? r + b : r, scale));
};
/**
 * Preserve scale while removing the sign.
 *
 * @param v - Value to process.
 * @returns The magnitude.
 * @example
 * ```ts
 * const x = BigDecimal.parse("-6").unwrap();
 * BigDecimal.format(BigDecimal.abs(x)); // "6"
 * ```
 * @category arithmetic
 */
export const abs = (v: BigDecimal) => create(magnitude(v.coefficient), v.scale);
/**
 * Reverse the sign without changing scale.
 *
 * @param v - Value to process.
 * @returns The additive inverse.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * BigDecimal.format(BigDecimal.negate(x)); // "-6"
 * ```
 * @category arithmetic
 */
export const negate = (v: BigDecimal) => create(-v.coefficient, v.scale);

/**
 * Raise to a non-negative safe integer exponent.
 *
 * @param v - Value to process.
 * @param exponent - Integer exponent.
 * @returns `Ok` with the power or a typed error for unsupported exponents or results.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * BigDecimal.format(BigDecimal.pow(x, 2).unwrap()); // "36"
 * ```
 * @category arithmetic
 */
export const pow = (v: BigDecimal, exponent: number) => {
  if (!Number.isSafeInteger(exponent) || exponent < 0) return invalid("Expected a non-negative safe integer");
  const scale = v.scale * exponent;
  if (!valid(scale)) return badScale();
  try { return Result.ok(create(v.coefficient ** BigInt(exponent), scale)); }
  catch (e) { if (e instanceof RangeError) return overflow(); throw e; }
};

/**
 * Round to the specified scale using an explicit rounding policy.
 *
 * @param v - Value to process.
 * @param scale - Decimal places, from -10,000 to 10,000. Negative scales represent powers of ten.
 * @param mode - Rounding rule for discarded digits.
 * @returns `Ok` with the rounded value in a Result.
 * @example
 * ```ts
 * const x = BigDecimal.parse("-2.5").unwrap();
 * BigDecimal.format(BigDecimal.round(x, 0, "halfEven").unwrap()); // "-2"
 * ```
 * @category rounding
 */
export const round = (v: BigDecimal, scale: number, mode: RoundingMode) => rescale(v, scale, mode);
/**
 * Round down, defaulting to an integer.
 *
 * @param v - Value to process.
 * @param scale - Decimal places, from -10,000 to 10,000. Negative scales represent powers of ten. Defaults to zero.
 * @returns `Ok` with the rounded value in a Result.
 * @example
 * ```ts
 * const x = BigDecimal.parse("-2.5").unwrap();
 * BigDecimal.format(BigDecimal.floor(x).unwrap()); // "-3"
 * ```
 * @category rounding
 */
export const floor = (v: BigDecimal, scale = 0) => round(v, scale, "floor");
/**
 * Round up, defaulting to an integer.
 *
 * @param v - Value to process.
 * @param scale - Decimal places, from -10,000 to 10,000. Negative scales represent powers of ten. Defaults to zero.
 * @returns `Ok` with the rounded value in a Result.
 * @example
 * ```ts
 * const x = BigDecimal.parse("-2.5").unwrap();
 * BigDecimal.format(BigDecimal.ceil(x).unwrap()); // "-2"
 * ```
 * @category rounding
 */
export const ceil = (v: BigDecimal, scale = 0) => round(v, scale, "ceil");
/**
 * Discard digits toward zero, defaulting to an integer.
 *
 * @param v - Value to process.
 * @param scale - Decimal places, from -10,000 to 10,000. Negative scales represent powers of ten. Defaults to zero.
 * @returns `Ok` with the rounded value in a Result.
 * @example
 * ```ts
 * const x = BigDecimal.parse("-2.5").unwrap();
 * BigDecimal.format(BigDecimal.truncate(x).unwrap()); // "-2"
 * ```
 * @category rounding
 */
export const truncate = (v: BigDecimal, scale = 0) => round(v, scale, "trunc");

/**
 * Add an iterable exactly. Empty input gives zero.
 *
 * @param values - Values to consume in iteration order.
 * @returns The total, starting at zero.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * const y = BigDecimal.parse("2").unwrap();
 * BigDecimal.format(BigDecimal.sum([x, y])); // "8"
 * ```
 * @category aggregation
 */
export const sum = (values: Iterable<BigDecimal>) => {
  let total = create(0n, 0);
  for (const v of values) total = add(total, v);
  return total;
};
/**
 * Sum a decimal projection. Thrown callbacks become Panics.
 *
 * @param items - Items to consume in iteration order.
 * @param valueOf - Extracts a numeric value from each item.
 * @returns The sum of the projected values, starting at zero.
 * @throws A `Panic` if the projection throws.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * const y = BigDecimal.parse("2").unwrap();
 * BigDecimal.format(BigDecimal.sumBy([x, y], item => item)); // "8"
 * ```
 * @category aggregation
 */
export const sumBy = <T>(items: Iterable<T>, valueOf: (item: T) => BigDecimal) => {
  let total = create(0n, 0);
  for (const item of items) total = add(total, guard("BigDecimal.sumBy", () => valueOf(item)));
  return total;
};
/**
 * Multiply an iterable in order. Empty input gives one.
 *
 * @param values - Values to consume in iteration order.
 * @returns `Ok` with the cumulative product, starting at one.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * const y = BigDecimal.parse("2").unwrap();
 * BigDecimal.format(BigDecimal.product([x, y]).unwrap()); // "12"
 * ```
 * @category aggregation
 */
export const product = (values: Iterable<BigDecimal>): Result<BigDecimal, InvalidScaleError> => {
  let total = create(1n, 0);
  for (const v of values) {
    const next = multiply(total, v);
    if (next.isErr()) return Result.err(next.error);
    total = next.value;
  }
  return Result.ok(total);
};
/**
 * Mean of a non-empty iterable. Repeating results require a rounding policy.
 *
 * @param values - Values to consume in iteration order.
 * @param options - Optional target scale and rounding mode. Omit for exact division.
 * @returns `Ok` with the mean or an error for empty input or an inexact conversion.
 * @example
 * ```ts
 * const x = BigDecimal.parse("6").unwrap();
 * const y = BigDecimal.parse("2").unwrap();
 * BigDecimal.format(BigDecimal.average([x, y]).unwrap()); // "4"
 * ```
 * @category aggregation
 */
export const average = (values: Iterable<BigDecimal>, options?: DivisionOptions) => {
  let total = create(0n, 0), count = 0n;
  for (const v of values) { total = add(total, v); count++; }
  return count ? divide(total, create(count, 0), options) : invalid("Expected non-empty input");
};
