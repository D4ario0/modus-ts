/**
 * Format numbers, currencies, dates, relative times and lists using an explicit locale.
 * Output depends on the host’s `Intl` data. A malformed locale tag, currency code, time zone or
 * option returns a `FormatError` instead of the `RangeError` that `Intl` throws.
 * @example
 * ```ts
 * import { Format } from "@modus.ts/i18n";
 * Format.currency(12.5, "USD", "en-US"); // Ok("$12.50")
 * Format.currency(12.5, "dollars", "en-US"); // Err(FormatError)
 * ```
 * @module
 */
import { Result, TaggedError } from "modus.ts/Result";

type Locale = string | Intl.Locale;

/**
 * `Intl` rejected a locale, currency, time zone, unit or option. `cause` holds the original error.
 * @category errors
 */
export class FormatError extends /* @__PURE__ */ TaggedError("Format.FormatError")<{
  message: string;
  cause: unknown;
}> {}

const run = (format: () => string): Result<string, FormatError> =>
  Result.try(format, cause => new FormatError({
    cause, message: cause instanceof Error ? cause.message : "Formatting failed",
  }));

/**
 * Format a decimal, percentage or measurement.
 * @returns The text, or `FormatError` for a malformed locale or out-of-range option.
 * @category numbers
 */
export const number = (value: number | bigint, locale: Locale, options?: Intl.NumberFormatOptions) =>
  run(() => new Intl.NumberFormat(locale, options).format(value));

/**
 * Format a major-unit amount such as `12.50` dollars. Precision defaults to the currency’s minor units.
 * @returns The text, or `FormatError` for an invalid currency code, locale or option.
 * @category numbers
 */
export const currency = (
  value: number | bigint, currency: string, locale: Locale,
  options?: Omit<Intl.NumberFormatOptions, "style" | "currency">,
) => number(value, locale, { ...options, style: "currency", currency });

/**
 * Format a `Date` or epoch milliseconds. Set `timeZone` for consistent output across hosts.
 * @returns The text, or `FormatError` for an invalid date, time zone or locale tag.
 * @category time
 */
export const dateTime = (value: Date | number, locale: Locale, options?: Intl.DateTimeFormatOptions) =>
  run(() => new Intl.DateTimeFormat(locale, options).format(value));

/**
 * Format a signed offset. Negative values refer to the past.
 * @returns The text, or `FormatError` for a non-finite offset, unsupported unit or malformed locale.
 * @example
 * ```ts
 * Format.relativeTime(-1, "day", "en", { numeric: "auto" }); // Ok("yesterday")
 * ```
 * @category time
 */
export const relativeTime = (
  value: number, unit: Intl.RelativeTimeFormatUnit, locale: Locale, options?: Intl.RelativeTimeFormatOptions,
) => run(() => new Intl.RelativeTimeFormat(locale, options).format(value, unit));

/**
 * Join words using localized punctuation and conjunctions.
 * @returns The text, or `FormatError` for a malformed locale or unsupported list style.
 * @category lists
 */
export const list = (items: readonly string[], locale: Locale, options?: Intl.ListFormatOptions) =>
  run(() => new Intl.ListFormat(locale, options).format(items));
