/** Convert decimal strings to scaled safe integers and back. For example, a value
 * with two decimal places can represent `12.34` as `1234`. Parsing and formatting
 * return a `Result` when the input or scaled value is invalid.
 * @module
 */
import { Result } from "modus.ts";
import { type InvalidNumberError, isSafeInteger, ParseError } from "modus.ts/num";
import { invalid } from "./internal/number.ts";

const malformed = (input: string, message: string) => Result.err(new ParseError({ input, message }));

/**
 * Inverse of {@link formatFixed}. Reject excess fractional digits instead of rounding.
 *
 * @param v - Signed or unsigned decimal text with a whole part and optional fraction. No exponent.
 * @param decimals - Number of fractional digits, a non-negative safe integer.
 * @returns `Ok` with a scaled safe integer. Short fractions are padded with zeros. Invalid text, excess digits and unsafe results give {@link ParseError}. Invalid precision gives {@link InvalidNumberError}.
 * @example
 * ```ts
 * FixedPoint.parseFixed("1.2", 2).unwrap(); // 120
 * ```
 * @category parsing
 */
export const parseFixed = (v: string, decimals: number): Result<number, ParseError | InvalidNumberError> => {
  if (!isSafeInteger(decimals) || decimals < 0)
    return invalid("decimals", decimals, "a non-negative safe integer");
  const match = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(v);
  if (!match) return malformed(v, "Expected a decimal with a whole-number part");
  const [, sign, whole, fraction = ""] = match;
  if (fraction.length > decimals) return malformed(v, "Too many fractional digits");
  const digits = (whole + fraction).replace(/^0+/, "");
  if (!digits) return Result.ok(0);
  const padding = decimals - fraction.length;
  if (digits.length + padding <= 16) {
    const n = Number(sign + digits + "0".repeat(padding));
    if (isSafeInteger(n)) return Result.ok(n);
  }
  return malformed(v, "Scaled value exceeds the safe integer range");
};

/**
 * Insert a decimal point into a scaled safe integer, preserving trailing zeros exactly.
 *
 * @param scaled - Safe integer in units of `10 ** -decimals`.
 * @param decimals - Number of fractional digits, a non-negative safe integer.
 * @returns `Ok` with fixed-point text suitable for {@link parseFixed}. Invalid inputs or an impossible string length give `Err`.
 * @example
 * ```ts
 * FixedPoint.formatFixed(-5, 2).unwrap(); // "-0.05"
 * ```
 * @category formatting
 */
export const formatFixed = (scaled: number, decimals: number): Result<string, InvalidNumberError> => {
  if (!isSafeInteger(scaled)) return invalid("scaled", scaled, "a safe integer");
  if (!isSafeInteger(decimals) || decimals < 0)
    return invalid("decimals", decimals, "a non-negative safe integer");
  if (decimals === 0) return Result.ok(String(scaled));
  try {
    const digits = String(Math.abs(scaled)).padStart(decimals + 1, "0");
    const sign = scaled < 0 ? "-" : "";
    return Result.ok(sign + digits.slice(0, -decimals) + "." + digits.slice(-decimals));
  } catch (error) {
    if (error instanceof RangeError) return invalid("decimals", decimals, "within the runtime string length limit");
    throw error;
  }
};
