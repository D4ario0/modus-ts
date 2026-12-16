/**
 * Exact base-ten arithmetic with arbitrary precision. A value is `coefficient × 10^-scale`,
 * stored with trailing zeros removed so equal values are structurally equal. Addition,
 * subtraction and multiplication are exact. Division needs a scale and a rounding mode.
 *
 * @example
 * ```ts
 * import { BigDecimal } from "@modus.ts/math";
 *
 * const price = BigDecimal.parse("19.99").getOrThrow();
 * const total = price.mul(BigDecimal.fromInt(3)).add(BigDecimal.parse("0.03").getOrThrow());
 * total.toString(); // "60"
 * 0.1 + 0.2;                                          // 0.30000000000000004
 * BigDecimal.parse("0.1").getOrThrow()
 *   .add(BigDecimal.parse("0.2").getOrThrow())
 *   .toString();                                      // "0.3"
 * ```
 * @module
 */
import { Result } from "modus.ts/Result";
import * as Data from "modus.ts/Data";
import { MathError } from "./MathError.ts";
import { abs, divRound, pow10, type Rounding } from "./internal.ts";

export type { Rounding };

const MAX_EXPONENT = 100_000;

/** An immutable decimal number. Build one with {@link make}, {@link parse} or {@link fromNumber}. */
export class BigDecimal extends Data.Class<{ coefficient: bigint; scale: number }> {
  /** Exact sum. */
  add(other: BigDecimal): BigDecimal {
    const [a, b, scale] = align(this, other);
    return make(a + b, scale);
  }

  /** Exact difference. */
  sub(other: BigDecimal): BigDecimal {
    const [a, b, scale] = align(this, other);
    return make(a - b, scale);
  }

  /** Exact product. */
  mul(other: BigDecimal): BigDecimal {
    return make(this.coefficient * other.coefficient, this.scale + other.scale);
  }

  /**
   * Divide and round to `scale` fractional digits.
   *
   * @param options.scale - Fractional digits kept in the result. May be negative to round to tens, hundreds and so on.
   * @param options.rounding - Defaults to `"halfEven"`.
   * @returns `Ok` with the rounded quotient, or `MathError` for a zero divisor or invalid scale.
   * @example
   * ```ts
   * const one = BigDecimal.fromInt(1);
   * one.div(BigDecimal.fromInt(3), { scale: 4 }).getOrThrow().toString(); // "0.3333"
   * ```
   */
  div(other: BigDecimal, options: { scale: number; rounding?: Rounding }): Result<BigDecimal, MathError> {
    const { scale, rounding = "halfEven" } = options;
    if (!Number.isSafeInteger(scale) || Math.abs(scale) > MAX_EXPONENT) {
      return invalid("scale", scale);
    }
    if (other.coefficient === 0n) {
      return Result.error(new MathError({ kind: "DivisionByZero", message: "Division by zero" }));
    }
    const shift = scale + other.scale - this.scale;
    const numerator = shift >= 0 ? this.coefficient * pow10(shift) : this.coefficient;
    const denominator = shift >= 0 ? other.coefficient : other.coefficient * pow10(-shift);
    return Result.ok(make(divRound(numerator, denominator, rounding), scale));
  }

  /** Round to `scale` fractional digits. A value with fewer digits is returned unchanged. */
  round(scale: number, rounding: Rounding = "halfEven"): BigDecimal {
    assertScale(scale);
    if (this.scale <= scale) return this;
    return make(divRound(this.coefficient, pow10(this.scale - scale), rounding), scale);
  }

  /** Flip the sign. */
  neg(): BigDecimal {
    return make(-this.coefficient, this.scale);
  }

  /** The magnitude. */
  abs(): BigDecimal {
    return this.coefficient < 0n ? this.neg() : this;
  }

  /** `-1`, `0` or `1`. */
  sign(): -1 | 0 | 1 {
    return this.coefficient < 0n ? -1 : this.coefficient > 0n ? 1 : 0;
  }

  isZero(): boolean {
    return this.coefficient === 0n;
  }

  /** Order two values. `-1` if this is smaller, `1` if larger, `0` if equal. */
  compare(other: BigDecimal): -1 | 0 | 1 {
    const [a, b] = align(this, other);
    return a < b ? -1 : a > b ? 1 : 0;
  }

  /** The nearest `number`. Large or very precise values lose precision. */
  toNumber(): number {
    return Number(this.toString());
  }

  /** Plain notation without an exponent, such as `"0.05"` or `"1200"`. Trailing zeros are not kept. */
  toString(): string {
    return render(this.coefficient, this.scale);
  }

  /**
   * Plain notation with exactly `scale` fractional digits, rounding if needed.
   *
   * @example
   * ```ts
   * BigDecimal.parse("2.5").getOrThrow().toFixed(2); // "2.50"
   * ```
   */
  toFixed(scale: number, rounding: Rounding = "halfEven"): string {
    assertScale(scale);
    const r = this.round(Math.max(scale, 0), rounding);
    return render(r.coefficient * pow10(Math.max(scale, 0) - r.scale), Math.max(scale, 0));
  }

  toJSON(): string {
    return this.toString();
  }
}

function assertScale(scale: number): void {
  if (!Number.isSafeInteger(scale) || Math.abs(scale) > MAX_EXPONENT) {
    throw new RangeError("Expected an integer scale within ±" + MAX_EXPONENT + ", got " + scale);
  }
}

function invalid(name: string, value: unknown): Result<never, MathError> {
  return Result.error(new MathError({ kind: "InvalidInput", message: "Invalid " + name + ": " + String(value) }));
}

function render(coefficient: bigint, scale: number): string {
  if (coefficient === 0n) return scale > 0 ? "0." + "0".repeat(scale) : "0";
  const sign = coefficient < 0n ? "-" : "";
  const digits = abs(coefficient).toString();
  if (scale <= 0) return sign + digits + "0".repeat(-scale);
  const padded = digits.padStart(scale + 1, "0");
  return sign + padded.slice(0, -scale) + "." + padded.slice(-scale);
}

/** Bring two values to a common scale. */
function align(a: BigDecimal, b: BigDecimal): [bigint, bigint, number] {
  const scale = Math.max(a.scale, b.scale);
  return [a.coefficient * pow10(scale - a.scale), b.coefficient * pow10(scale - b.scale), scale];
}

/**
 * Create `coefficient × 10^-scale`. Trailing zeros are removed, so `make(100n, 2)` equals `make(1n)`.
 *
 * @throws RangeError if `scale` is not an integer within ±100000.
 * @example
 * ```ts
 * BigDecimal.make(1999n, 2).toString(); // "19.99"
 * ```
 */
export function make(coefficient: bigint, scale = 0): BigDecimal {
  assertScale(scale);
  if (coefficient === 0n) return zero;
  while (coefficient % 10n === 0n) {
    coefficient /= 10n;
    scale--;
  }
  return new BigDecimal({ coefficient, scale });
}

/** The value `0`. */
export const zero: BigDecimal = /* @__PURE__ */ new BigDecimal({ coefficient: 0n, scale: 0 });
/** The value `1`. */
export const one: BigDecimal = /* @__PURE__ */ make(1n);

/** An exact decimal from a `bigint` or a safe integer. */
export function fromInt(value: bigint | number): BigDecimal {
  if (typeof value === "number" && !Number.isSafeInteger(value)) {
    throw new RangeError("Expected a safe integer, got " + value);
  }
  return make(BigInt(value));
}

/**
 * Parse decimal text, optionally signed and with an exponent. No whitespace, no `NaN` or `Infinity`.
 *
 * @returns `Ok` with the exact value, or a `Parse` {@link MathError}.
 * @example
 * ```ts
 * BigDecimal.parse("-1.50e2").getOrThrow().toString(); // "-150"
 * ```
 */
export function parse(text: string): Result<BigDecimal, MathError> {
  const match = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:[eE]([+-]?\d+))?$/.exec(text);
  const fail = () => Result.error(new MathError({ kind: "Parse", message: "Invalid decimal: " + text }));
  if (!match) return fail();
  const [, sign, whole = "", fraction1 = "", fraction2 = "", exponent = "0"] = match;
  const fraction = fraction1 || fraction2;
  const power = Number(exponent) - fraction.length;
  if (!Number.isSafeInteger(power) || Math.abs(power) > MAX_EXPONENT) return fail();
  const digits = BigInt(whole + fraction);
  return Result.ok(make(sign === "-" ? -digits : digits, -power));
}

/**
 * Convert a finite number using its shortest round-trip spelling, so `0.1` becomes exactly `0.1`.
 *
 * @returns `Ok`, or an `InvalidInput` {@link MathError} for `NaN` and infinities.
 */
export function fromNumber(value: number): Result<BigDecimal, MathError> {
  return Number.isFinite(value) ? parse(String(value)) : invalid("number", value);
}

/** Add values exactly. An empty input gives {@link zero}. */
export function sum(values: Iterable<BigDecimal>): BigDecimal {
  let total = zero;
  for (const value of values) total = total.add(value);
  return total;
}
