/**
 * Exact fractions of arbitrary-size integers, always in lowest terms with a positive denominator.
 * Use this when a result like `1/3` must stay exact through a chain of operations.
 *
 * @example
 * ```ts
 * import { Rational } from "@modus.ts/math";
 *
 * const third = Rational.make(1n, 3n).getOrThrow();
 * third.add(third).add(third).toString(); // "1"
 * third.toBigDecimal(4).toString();       // "0.3333"
 * ```
 * @module
 */
import { Result } from "modus.ts/Result";
import * as Data from "modus.ts/Data";
import * as BigDecimal from "./BigDecimal.ts";
import { MathError } from "./MathError.ts";
import { abs, divRound, gcd, pow10, type Rounding } from "./internal.ts";

/** An immutable fraction. Build one with {@link make}, {@link parse} or {@link fromInt}. */
export class Rational extends Data.Class<{ numerator: bigint; denominator: bigint }> {
  add(other: Rational): Rational {
    return build(
      this.numerator * other.denominator + other.numerator * this.denominator,
      this.denominator * other.denominator,
    );
  }

  sub(other: Rational): Rational {
    return this.add(other.neg());
  }

  mul(other: Rational): Rational {
    return build(this.numerator * other.numerator, this.denominator * other.denominator);
  }

  /** Divide exactly. A zero divisor gives a `DivisionByZero` {@link MathError}. */
  div(other: Rational): Result<Rational, MathError> {
    if (other.numerator === 0n) return divisionByZero();
    return Result.ok(build(this.numerator * other.denominator, this.denominator * other.numerator));
  }

  /** The reciprocal. Zero gives a `DivisionByZero` {@link MathError}. */
  inv(): Result<Rational, MathError> {
    return fromInt(1n).div(this);
  }

  neg(): Rational {
    return new Rational({ numerator: -this.numerator, denominator: this.denominator });
  }

  abs(): Rational {
    return this.numerator < 0n ? this.neg() : this;
  }

  sign(): -1 | 0 | 1 {
    return this.numerator < 0n ? -1 : this.numerator > 0n ? 1 : 0;
  }

  isZero(): boolean {
    return this.numerator === 0n;
  }

  /** Order two fractions. `-1` if this is smaller, `1` if larger, `0` if equal. */
  compare(other: Rational): -1 | 0 | 1 {
    const a = this.numerator * other.denominator;
    const b = other.numerator * this.denominator;
    return a < b ? -1 : a > b ? 1 : 0;
  }

  /** Round to a decimal with `scale` fractional digits. */
  toBigDecimal(scale: number, rounding: Rounding = "halfEven"): BigDecimal.BigDecimal {
    return BigDecimal.make(divRound(this.numerator * pow10(scale), this.denominator, rounding), scale);
  }

  /** The nearest `number`. */
  toNumber(): number {
    const { numerator: n, denominator: d } = this;
    if (abs(n) <= BigInt(Number.MAX_SAFE_INTEGER) && d <= BigInt(Number.MAX_SAFE_INTEGER)) {
      return Number(n) / Number(d);
    }
    const extra = Math.max(0, d.toString().length - abs(n).toString().length);
    return this.toBigDecimal(20 + extra).toNumber();
  }

  /** `"3/4"`, or just the integer when the denominator is `1`. */
  toString(): string {
    return this.denominator === 1n ? String(this.numerator) : this.numerator + "/" + this.denominator;
  }

  toJSON(): string {
    return this.toString();
  }
}

function divisionByZero(): Result<never, MathError> {
  return Result.error(new MathError({ kind: "DivisionByZero", message: "Division by zero" }));
}

/** Reduce and fix the sign. The denominator must be nonzero. */
function build(numerator: bigint, denominator: bigint): Rational {
  const divisor = gcd(numerator, denominator) || 1n;
  const sign = denominator < 0n ? -1n : 1n;
  return new Rational({ numerator: (sign * numerator) / divisor, denominator: (sign * denominator) / divisor });
}

/**
 * Create `numerator / denominator` in lowest terms.
 *
 * @returns `Ok`, or a `DivisionByZero` {@link MathError} when `denominator` is `0n`.
 * @example
 * ```ts
 * Rational.make(6n, -8n).getOrThrow().toString(); // "-3/4"
 * ```
 */
export function make(numerator: bigint, denominator: bigint = 1n): Result<Rational, MathError> {
  return denominator === 0n ? divisionByZero() : Result.ok(build(numerator, denominator));
}

/** An integer as a fraction. */
export function fromInt(value: bigint | number): Rational {
  if (typeof value === "number" && !Number.isSafeInteger(value)) {
    throw new RangeError("Expected a safe integer, got " + value);
  }
  return build(BigInt(value), 1n);
}

/** The exact fraction equal to a decimal. */
export function fromBigDecimal(value: BigDecimal.BigDecimal): Rational {
  return value.scale > 0
    ? build(value.coefficient, pow10(value.scale))
    : build(value.coefficient * pow10(-value.scale), 1n);
}

/**
 * Parse `"3/4"`, `"-6/8"` or a plain decimal such as `"1.25"`. Whitespace is not allowed.
 *
 * @returns `Ok`, a `Parse` {@link MathError} for bad text, or `DivisionByZero` for `"1/0"`.
 */
export function parse(text: string): Result<Rational, MathError> {
  const slash = text.indexOf("/");
  if (slash < 0) return BigDecimal.parse(text).map(fromBigDecimal);
  const top = /^[+-]?\d+$/.test(text.slice(0, slash)) ? BigInt(text.slice(0, slash)) : undefined;
  const bottom = /^\d+$/.test(text.slice(slash + 1)) ? BigInt(text.slice(slash + 1)) : undefined;
  if (top === undefined || bottom === undefined) {
    return Result.error(new MathError({ kind: "Parse", message: "Invalid fraction: " + text }));
  }
  return make(top, bottom);
}

/** Add fractions exactly. An empty input gives zero. */
export function sum(values: Iterable<Rational>): Rational {
  let total = fromInt(0n);
  for (const value of values) total = total.add(value);
  return total;
}
