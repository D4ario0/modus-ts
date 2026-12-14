/**
 * Immutable fractions with a positive denominator. Values are reduced to lowest terms, including zero as 0/1.
 *
 * @example
 * ```ts
 * import { Rational } from "modus.ts";
 * Rational.parse("6/8").map(Rational.format).unwrap(); // "3/4"
 * ```
 * @module
 */
import { Result, TaggedError } from "../internal/result.ts";
import { guard } from "../internal/guard.ts";
import { gcd as factor, magnitude, order, quotient, binary, exactNumber, ten, type RoundingMode } from "./internal/arithmetic.ts";
export type { RoundingMode } from "./internal/arithmetic.ts";
import * as Decimal from "./BigDecimal.ts";

/** Input does not use the supported numeric syntax.
 * @category errors
 */
export class ParseError extends TaggedError("Rational.ParseError")<{ message: string }> {}

/** A denominator or divisor was zero.
 * @category errors
 */
export class DivisionByZeroError extends TaggedError("Rational.DivisionByZeroError")<{ message: string }> {}

/** An operand is outside the operation's domain.
 * @category errors
 */
export class InvalidArgumentError extends TaggedError("Rational.InvalidArgumentError")<{ message: string }> {}

/** The requested conversion or exact operation would lose precision.
 * @category errors
 */
export class PrecisionLossError extends TaggedError("Rational.PrecisionLossError")<{ message: string }> {}

/** The result exceeds the supported size.
 * @category errors
 */
export class OverflowError extends TaggedError("Rational.OverflowError")<{ message: string }> {}

/** The decimal scale must be an integer between -10,000 and 10,000.
 * @category errors
 */
export class InvalidScaleError extends TaggedError("Rational.InvalidScaleError")<{ message: string }> {}

const invalid = (message: string) => Result.err(new InvalidArgumentError({ message }));
const zero = () => Result.err(new DivisionByZeroError({ message: "Division by zero" }));
const loss = () => Result.err(new PrecisionLossError({ message: "Exact result is not representable" }));
const overflow = () => Result.err(new OverflowError({ message: "Result exceeds supported size" }));
const badScale = () => Result.err(new InvalidScaleError({ message: "Expected an integer scale from -10000 to 10000" }));

/** A fraction in lowest terms with a strictly positive denominator. */
export interface Rational {
  /** Signed numerator in lowest terms. */
  readonly numerator: bigint;
  /** Positive denominator, one for integers. */
  readonly denominator: bigint;
  readonly [brand]: true;
}
declare const brand: unique symbol;

const instances = new WeakSet<object>();

/** Internal callers ensure the denominator is nonzero. */
function create(n: bigint, d = 1n): Rational {
  const g = d < 0n ? -factor(n, d) : factor(n, d);
  const value = Object.freeze({ numerator: n / g, denominator: d / g }) as Rational;
  instances.add(value);
  return value;
}

/**
 * Recognize validated fractions created by this module.
 *
 * @param v - Value to test.
 * @returns True when the input was created by Rational.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * Rational.isRational(x); // true
 * ```
 * @category predicates
 */
export const isRational = (v: unknown): v is Rational =>
  typeof v === "object" && v !== null && instances.has(v);

/**
 * Reduce a fraction and normalize the sign. Reject zero denominators.
 *
 * @param numerator - Signed numerator.
 * @param denominator - Nonzero denominator.
 * @returns A validated immutable value or a typed construction error.
 * @example
 * ```ts
 * Rational.format(Rational.make(6n, 8n).unwrap()); // "3/4"
 * ```
 * @category construction
 */
export const make = (numerator: bigint, denominator: bigint): Result<Rational, DivisionByZeroError> =>
  denominator ? Result.ok(create(numerator, denominator)) : zero();

/**
 * Convert an integer to a fraction with denominator one.
 *
 * @param v - Integer to represent exactly.
 * @returns The exact integer in the target representation.
 * @example
 * ```ts
 * Rational.format(Rational.fromBigInt(42n)); // "42"
 * ```
 * @category construction
 */
export const fromBigInt = (v: bigint) => create(v);

/**
 * Convert the exact binary64 value. Use parse for decimal literals.
 *
 * @param v - Finite JavaScript number. The original binary value is preserved exactly.
 * @returns `Ok` with the converted value or InvalidArgumentError for unsupported input.
 * @example
 * ```ts
 * Rational.format(Rational.fromNumber(0.5).unwrap()); // "1/2"
 * Rational.equals(Rational.fromNumber(0.1).unwrap(), Rational.parse("0.1").unwrap()); // false
 * ```
 * @category construction
 */
export const fromNumber = (v: number) => {
  if (!Number.isFinite(v)) return invalid("Expected a finite number");
  const { n, power } = binary(v);
  return Result.ok(power >= 0 ? create(n << BigInt(power)) : create(n, 1n << BigInt(-power)));
};

/**
 * Convert a decimal exactly, including negative scales.
 *
 * @param v - Decimal to convert exactly.
 * @returns The exact fraction represented by the decimal.
 * @example
 * ```ts
 * Rational.format(Rational.fromBigDecimal(BigDecimal.parse("1.25").unwrap())); // "5/4"
 * ```
 * @category construction
 */
export const fromBigDecimal = (v: Decimal.BigDecimal) =>
  v.scale < 0 ? create(v.coefficient * ten(-v.scale)) : create(v.coefficient, ten(v.scale));

/**
 * Parse an integer, decimal, scientific notation or signed integer pair separated by a slash.
 *
 * @param v - Numeric text without surrounding whitespace.
 * @returns `Ok` with the parsed value or a typed error for invalid syntax or unsupported size.
 * @example
 * ```ts
 * Rational.format(Rational.parse("1/3").unwrap()); // "1/3"
 * ```
 * @category construction
 */
export const parse = (v: string): Result<Rational, ParseError | DivisionByZeroError | InvalidScaleError | OverflowError> => {
  const pair = /^([+-]?\d+)\/([+-]?\d+)$/.exec(v);
  if (pair) {
    try { return make(BigInt(pair[1]), BigInt(pair[2])); }
    catch (e) { if (e instanceof RangeError) return overflow(); throw e; }
  }
  const parsed = Decimal.parse(v);
  if (parsed.isOk()) return Result.ok(fromBigDecimal(parsed.value));
  if (parsed.error instanceof Decimal.InvalidScaleError) return badScale();
  if (parsed.error instanceof Decimal.OverflowError) return overflow();
  return Result.err(new ParseError({ message: "Expected a fraction or decimal" }));
};

/**
 * Render an integer or a reduced numerator/denominator pair.
 *
 * @param v - Value to process.
 * @returns The exact value as text.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * Rational.format(x); // "6"
 * ```
 * @category conversion
 */
export const format = (v: Rational) =>
  v.denominator === 1n ? String(v.numerator) : `${v.numerator}/${v.denominator}`;

/**
 * Convert only exact finite binary64 values.
 *
 * @param v - Value to process.
 * @returns `Ok` with the converted number or PrecisionLossError.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * Rational.toNumber(x).unwrap(); // 6
 * ```
 * @category conversion
 */
export const toNumber = (v: Rational) => {
  const n = exactNumber(v.numerator, v.denominator);
  return n === undefined ? loss() : Result.ok(n);
};

/**
 * Convert exactly unless a rounding mode is supplied.
 *
 * @param v - Value to process.
 * @param mode - Rounding rule for discarded digits.
 * @returns An integer or PrecisionLossError if rounding is required but no mode was supplied.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * Rational.toBigInt(x).unwrap(); // 6n
 * ```
 * @category conversion
 */
export const toBigInt = (v: Rational, mode?: RoundingMode) => {
  const q = quotient(v.numerator, v.denominator, mode);
  return q === undefined ? loss() : Result.ok(q);
};

/**
 * Convert terminating fractions exactly. Repeating fractions require a scale and mode.
 *
 * @param v - Value to process.
 * @param options - Optional target scale and rounding mode. Omit for exact division.
 * @returns A decimal or a scale or precision error.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * BigDecimal.format(Rational.toBigDecimal(x).unwrap()); // "6"
 * ```
 * @category conversion
 */
export const toBigDecimal = (v: Rational, options?: Decimal.DivisionOptions):
  Result<Decimal.BigDecimal, InvalidScaleError | PrecisionLossError> => {
  const r = Decimal.divide(Decimal.fromBigInt(v.numerator), Decimal.fromBigInt(v.denominator), options);
  if (r.isOk()) return Result.ok(r.value);
  return r.error instanceof Decimal.InvalidScaleError ? badScale() : loss();
};

/**
 * Test whether the reduced denominator is one.
 *
 * @param v - Value to test.
 * @returns True when the value has no fractional part.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * Rational.isInteger(x); // true
 * ```
 * @category predicates
 */
export const isInteger = (v: Rational) => v.denominator === 1n;
/**
 * Compare exact cross products.
 *
 * @param v - First operand.
 * @param other - Second operand.
 * @returns -1 for less, 0 for equal or 1 for greater.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * const y = Rational.parse("2").unwrap();
 * Rational.compare(x, y); // 1
 * ```
 * @category comparison
 */
export const compare = (v: Rational, other: Rational) =>
  order(v.numerator * other.denominator, other.numerator * v.denominator);
/**
 * Compare canonical fractions for equality.
 *
 * @param v - First operand.
 * @param other - Second operand.
 * @returns True when the values are numerically equal.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * const y = Rational.parse("2").unwrap();
 * Rational.equals(x, y); // false
 * ```
 * @category comparison
 */
export const equals = (v: Rational, other: Rational) =>
  v.numerator === other.numerator && v.denominator === other.denominator;

/**
 * Test whether the value is zero.
 *
 * @param v - Value to test.
 * @returns True when the value equals zero.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * Rational.isZero(x); // false
 * ```
 * @category predicates
 */
export const isZero = (v: Rational): boolean => v.numerator === 0n;

/**
 * Test whether the value is positive.
 *
 * @param v - Value to test.
 * @returns True when the value is strictly positive.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * Rational.isPositive(x); // true
 * ```
 * @category predicates
 */
export const isPositive = (v: Rational): boolean => v.numerator > 0n;

/**
 * Test whether the value is negative.
 *
 * @param v - Value to test.
 * @returns True when the value is strictly negative.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * Rational.isNegative(x); // false
 * ```
 * @category predicates
 */
export const isNegative = (v: Rational): boolean => v.numerator < 0n;

/**
 * Inclusive range test. Reversed bounds give false.
 *
 * @param v - Value to test.
 * @param bounds - Inclusive min and max bounds.
 * @returns True when both inclusive comparisons hold.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * const y = Rational.parse("2").unwrap();
 * Rational.isBetween(x, { min: y, max: x }); // true
 * ```
 * @category predicates
 */
export const isBetween = (v: Rational, { min, max }: { min: Rational; max: Rational }): boolean =>
  compare(v, min) >= 0 && compare(v, max) <= 0;

/**
 * Return the smaller value, preferring the first on ties.
 *
 * @param v - First operand.
 * @param other - Second operand.
 * @returns The smaller operand.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * const y = Rational.parse("2").unwrap();
 * Rational.format(Rational.min(x, y)); // "2"
 * ```
 * @category comparison
 */
export const min = (v: Rational, other: Rational): Rational => compare(v, other) <= 0 ? v : other;

/**
 * Return the larger value, preferring the first on ties.
 *
 * @param v - First operand.
 * @param other - Second operand.
 * @returns The larger operand.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * const y = Rational.parse("2").unwrap();
 * Rational.format(Rational.max(x, y)); // "6"
 * ```
 * @category comparison
 */
export const max = (v: Rational, other: Rational): Rational => compare(v, other) >= 0 ? v : other;

/**
 * Restrict a value to an inclusive interval. Reversed bounds give InvalidArgumentError.
 *
 * @param v - Value to process.
 * @param bounds - Inclusive min and max bounds.
 * @returns `Ok` with the constrained value or InvalidArgumentError for reversed bounds.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * const y = Rational.parse("2").unwrap();
 * Rational.format(Rational.clamp(x, { min: y, max: y }).unwrap()); // "2"
 * ```
 * @category comparison
 */
export const clamp = (v: Rational, bounds: { min: Rational; max: Rational }): Result<Rational, InvalidArgumentError> =>
  compare(bounds.min, bounds.max) > 0 ? invalid("Reversed bounds") : Result.ok(max(bounds.min, min(v, bounds.max)));

function combine(v: Rational, other: Rational, sign: bigint) {
  const g = factor(v.denominator, other.denominator);
  const a = other.denominator / g, b = v.denominator / g;
  return create(v.numerator * a + sign * other.numerator * b, v.denominator * a);
}

/**
 * Add exact fractions using a common denominator.
 *
 * @param v - First operand.
 * @param other - Second operand.
 * @returns The exact sum.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * const y = Rational.parse("2").unwrap();
 * Rational.format(Rational.add(x, y)); // "8"
 * ```
 * @category arithmetic
 */
export const add = (v: Rational, other: Rational) => combine(v, other, 1n);
/**
 * Subtract exact fractions and reduce the result.
 *
 * @param v - First operand.
 * @param other - Second operand.
 * @returns The exact difference.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * const y = Rational.parse("2").unwrap();
 * Rational.format(Rational.subtract(x, y)); // "4"
 * ```
 * @category arithmetic
 */
export const subtract = (v: Rational, other: Rational) => combine(v, other, -1n);

function times(v: Rational, n: bigint, d: bigint) {
  const a = factor(v.numerator, d), b = factor(n, v.denominator);
  return create((v.numerator / a) * (n / b), (v.denominator / b) * (d / a));
}

/**
 * Multiply after cancelling common factors.
 *
 * @param v - First operand.
 * @param other - Second operand.
 * @returns The reduced product.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * const y = Rational.parse("2").unwrap();
 * Rational.format(Rational.multiply(x, y)); // "12"
 * ```
 * @category arithmetic
 */
export const multiply = (v: Rational, other: Rational) => times(v, other.numerator, other.denominator);
/**
 * Divide exactly by a nonzero fraction.
 *
 * @param v - Value to process.
 * @param divisor - Nonzero divisor.
 * @returns `Ok` with the quotient or DivisionByZeroError for a zero divisor.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * const y = Rational.parse("2").unwrap();
 * Rational.format(Rational.divide(x, y).unwrap()); // "3"
 * ```
 * @category arithmetic
 */
export const divide = (v: Rational, divisor: Rational) =>
  divisor.numerator ? Result.ok(times(v, divisor.denominator, divisor.numerator)) : zero();
/**
 * Invert a nonzero fraction.
 *
 * @param v - Value to process.
 * @returns `Ok` with the inverted fraction or DivisionByZeroError for zero.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * Rational.format(Rational.reciprocal(x).unwrap()); // "1/6"
 * ```
 * @category arithmetic
 */
export const reciprocal = (v: Rational) => make(v.denominator, v.numerator);
/**
 * Return the non-negative magnitude.
 *
 * @param v - Value to process.
 * @returns The magnitude.
 * @example
 * ```ts
 * const x = Rational.parse("-6").unwrap();
 * Rational.format(Rational.abs(x)); // "6"
 * ```
 * @category arithmetic
 */
export const abs = (v: Rational) => create(magnitude(v.numerator), v.denominator);
/**
 * Reverse the numerator's sign.
 *
 * @param v - Value to process.
 * @returns The additive inverse.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * Rational.format(Rational.negate(x)); // "-6"
 * ```
 * @category arithmetic
 */
export const negate = (v: Rational) => create(-v.numerator, v.denominator);

/**
 * Raise to a safe integer power. Negative exponents invert the base first.
 *
 * @param v - Value to process.
 * @param exponent - Integer exponent.
 * @returns `Ok` with the power or a typed error for unsupported exponents or results.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * Rational.format(Rational.pow(x, 2).unwrap()); // "36"
 * ```
 * @category arithmetic
 */
export const pow = (v: Rational, exponent: number) => {
  if (!Number.isSafeInteger(exponent)) return invalid("Expected a safe integer exponent");
  if (exponent < 0 && !v.numerator) return zero();
  const e = BigInt(Math.abs(exponent));
  try {
    const n = v.numerator ** e, d = v.denominator ** e;
    return Result.ok(exponent < 0 ? create(d, n) : create(n, d));
  } catch (error) { if (error instanceof RangeError) return overflow(); throw error; }
};

/**
 * Round an exact fraction to an integer using the specified mode.
 *
 * @param v - Value to process.
 * @param mode - Rounding rule for discarded digits.
 * @returns The rounded bigint.
 * @example
 * ```ts
 * const x = Rational.parse("-2.5").unwrap();
 * Rational.round(x, "halfEven"); // -2n
 * ```
 * @category rounding
 */
export const round = (v: Rational, mode: RoundingMode) => quotient(v.numerator, v.denominator, mode)!;
/**
 * Greatest integer no larger than the fraction.
 *
 * @param v - Value to process.
 * @returns The rounded bigint.
 * @example
 * ```ts
 * const x = Rational.parse("-2.5").unwrap();
 * Rational.floor(x); // -3n
 * ```
 * @category rounding
 */
export const floor = (v: Rational) => round(v, "floor");
/**
 * Least integer no smaller than the fraction.
 *
 * @param v - Value to process.
 * @returns The rounded bigint.
 * @example
 * ```ts
 * const x = Rational.parse("-2.5").unwrap();
 * Rational.ceil(x); // -2n
 * ```
 * @category rounding
 */
export const ceil = (v: Rational) => round(v, "ceil");
/**
 * Discard the fractional part toward zero.
 *
 * @param v - Value to process.
 * @returns The rounded bigint.
 * @example
 * ```ts
 * const x = Rational.parse("-2.5").unwrap();
 * Rational.truncate(x); // -2n
 * ```
 * @category rounding
 */
export const truncate = (v: Rational) => round(v, "trunc");

/**
 * Add an iterable exactly. Empty input gives zero.
 *
 * @param values - Values to consume in iteration order.
 * @returns The total, starting at zero.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * const y = Rational.parse("2").unwrap();
 * Rational.format(Rational.sum([x, y])); // "8"
 * ```
 * @category aggregation
 */
export const sum = (values: Iterable<Rational>) => {
  let total = create(0n);
  for (const v of values) total = combine(total, v, 1n);
  return total;
};
/**
 * Sum a fraction projection. Thrown callbacks become Panics.
 *
 * @param items - Items to consume in iteration order.
 * @param valueOf - Extracts a numeric value from each item.
 * @returns The sum of the projected values, starting at zero.
 * @throws A `Panic` if the projection throws.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * const y = Rational.parse("2").unwrap();
 * Rational.format(Rational.sumBy([x, y], item => item)); // "8"
 * ```
 * @category aggregation
 */
export const sumBy = <T>(items: Iterable<T>, valueOf: (item: T) => Rational) => {
  let total = create(0n);
  for (const item of items) total = combine(total, guard("Rational.sumBy", () => valueOf(item)), 1n);
  return total;
};
/**
 * Multiply an iterable exactly. Empty input gives one.
 *
 * @param values - Values to consume in iteration order.
 * @returns The cumulative product, starting at one.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * const y = Rational.parse("2").unwrap();
 * Rational.format(Rational.product([x, y])); // "12"
 * ```
 * @category aggregation
 */
export const product = (values: Iterable<Rational>) => {
  let total = create(1n);
  for (const v of values) total = times(total, v.numerator, v.denominator);
  return total;
};
/**
 * Compute the exact mean of a non-empty iterable.
 *
 * @param values - Values to consume in iteration order.
 * @returns `Ok` with the mean or an error for empty input.
 * @example
 * ```ts
 * const x = Rational.parse("6").unwrap();
 * const y = Rational.parse("2").unwrap();
 * Rational.format(Rational.average([x, y]).unwrap()); // "4"
 * ```
 * @category aggregation
 */
export const average = (values: Iterable<Rational>) => {
  let total = create(0n), count = 0n;
  for (const v of values) { total = combine(total, v, 1n); count++; }
  return count ? Result.ok(create(total.numerator, total.denominator * count)) : invalid("Expected non-empty input");
};
