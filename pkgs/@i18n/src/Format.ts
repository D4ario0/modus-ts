/**
 * Format values with the host's Intl implementation. Each operation takes an explicit locale and throws RangeError for invalid input, as Intl does.
 * @example
 * ```ts
 * import { Format } from "@modus.ts/i18n";
 * Format.currency(12.5, "USD", "en-US"); // "$12.50"
 * ```
 * @module
 */
type Locale = string | Intl.Locale;

/** Format a decimal, percentage or measurement. */
export const number = (value: number | bigint, locale: Locale, options?: Intl.NumberFormatOptions) =>
  new Intl.NumberFormat(locale, options).format(value);

/** Format a major-unit amount using the currency's default precision. */
export const currency = (
  value: number | bigint, currency: string, locale: Locale,
  options?: Omit<Intl.NumberFormatOptions, "style" | "currency">,
) => number(value, locale, { ...options, style: "currency", currency });

/** Format a Date or epoch milliseconds. Pass timeZone for consistent output across hosts. */
export const dateTime = (value: Date | number, locale: Locale, options?: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale, options).format(value);

/** Format a signed offset such as -1 day or +3 weeks. */
export const relativeTime = (
  value: number, unit: Intl.RelativeTimeFormatUnit, locale: Locale, options?: Intl.RelativeTimeFormatOptions,
) => new Intl.RelativeTimeFormat(locale, options).format(value, unit);

/** Join words using localized punctuation and conjunctions. */
export const list = (items: readonly string[], locale: Locale, options?: Intl.ListFormatOptions) =>
  new Intl.ListFormat(locale, options).format(items);
