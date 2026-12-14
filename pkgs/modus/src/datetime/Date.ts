/**
 * Calendar dates without a clock time or time zone, such as a birthday or an invoice date.
 * Values are immutable Temporal `PlainDate` objects.
 *
 * - Construct with {@link make} or {@link parse}. Invalid dates such as `2024-02-30` are an
 *   `Err`, never silently shifted.
 * - Arithmetic returns a new value. Adding a month to Jan 31 lands on the last day of February
 *   unless you pass `{ overflow: "reject" }`.
 * - To combine with a time or a zone, use `DateTime`.
 *
 * `Date` shadows JavaScript's built-in. Import it as `Date as CalendarDate` to keep both in scope.
 *
 * @example
 * ```ts
 * import { Date as CalendarDate } from "modus.ts";
 *
 * const day = CalendarDate.make({ year: 2024, month: 2, day: 29 }).unwrap();
 * CalendarDate.format(day);              // "2024-02-29"
 * CalendarDate.add(day, { days: 1 }).unwrap();    // 2024-03-01
 * CalendarDate.parse("2024-02-30");               // Err(DateError): no such day
 * ```
 * @module
 */
import { TaggedError } from "../internal/result.ts";
import { Temporal, attempt } from "../internal/temporal.ts";

/** A native or polyfilled `Temporal.PlainDate` from the active runtime.
 * @category model
 */
export type Date = Temporal.PlainDate;

/** A Temporal operation failed. The underlying exception is available as `cause`.
 * @category errors
 */
export class DateError extends TaggedError("Date.DateError")<{
  cause: unknown;
  message: string;
}> {}

const run = attempt(DateError);

/**
 * Recognize values created by the active Temporal implementation.
 *
 * @example
 * ```ts
 * Date.isDate(Date.parse("2024-02-29").unwrap()); // true
 * Date.isDate("2024-02-29");                       // false: text is not a date
 * ```
 * @category predicates
 */
export const isDate = (v: unknown): v is Date => v instanceof Temporal.PlainDate;

/**
 * Construct a value using Temporal conversion rules. Out-of-range fields are rejected by default.
 *
 * @param v - A Temporal value, field object or ISO string accepted by `Temporal.PlainDate.from`.
 * @param options - Set `overflow` to `"constrain"` to clamp out-of-range object fields.
 * @returns The converted value or a {@link DateError}.
 * @example
 * ```ts
 * Date.make({ year: 2024, month: 2, day: 29 }).unwrap();
 * ```
 * @category constructors
 */
export const make = (v: Temporal.PlainDateLike, options?: Temporal.OverflowOptions) =>
  run(() => Temporal.PlainDate.from(v, { overflow: options?.overflow ?? "reject" }));

/**
 * Parse ISO text using `Temporal.PlainDate.from`. Only the plain components are retained.
 *
 * @param text - ISO text such as `"2024-02-29"`.
 * @returns The parsed value or a {@link DateError} for invalid input.
 * @example
 * ```ts
 * Date.parse("2024-02-29"); // Ok(2024-02-29)
 * Date.parse("2024-02-30"); // Err(DateError)
 * ```
 * @category decoding
 */
export const parse = (text: string) => make(text);

/**
 * Read the current ISO date in a time zone.
 * @param timeZone - IANA zone name or numeric offset. Defaults to the runtime's local zone.
 * @returns The current value or a {@link DateError} for an invalid zone.
 * @example
 * ```ts
 * Date.today("UTC").unwrap();
 * ```
 * @category constructors
 */
export const today = (timeZone?: string) => run(() => Temporal.Now.plainDateISO(timeZone));

/**
 * Test whether text parses as a valid value. Use it where only a yes or no is needed, such as a
 * schema refinement. Use {@link parse} when you need the value or the error.
 *
 * @example
 * ```ts
 * Date.isValid("2024-02-29"); // true
 * Date.isValid("nope");       // false
 * ```
 * @category predicates
 */
export const isValid = (text: string): boolean => parse(text).isOk();

/**
 * Format ISO text using Temporal's calendar or precision settings where applicable.
 *
 * @param v - Value to format.
 * @param options - Options accepted by `Temporal.PlainDate.toString`.
 * @returns ISO text. Invalid options are a programmer error and throw.
 * @example
 * ```ts
 * Date.format(Date.parse("2024-02-29").unwrap()); // "2024-02-29"
 * ```
 * @category encoding
 */
export const format = (v: Date, options?: Parameters<Date["toString"]>[0]) => v.toString(options);

/**
 * Order two values chronologically. Returns -1, 0 or 1.
 *
 * @example
 * ```ts
 * const a = Date.parse("2024-01-31").unwrap();
 * const b = Date.parse("2024-02-01").unwrap();
 * Date.compare(a, b); // -1
 * dates.sort(Date.compare);
 * ```
 * @category comparison
 */
export const compare = (v: Date, other: Date) => Temporal.PlainDate.compare(v, other);

/**
 * Test Temporal equality, including the calendar.
 *
 * @example
 * ```ts
 * Date.equals(a, Date.parse("2024-01-31").unwrap()); // true
 * ```
 * @category comparison
 */
export const equals = (v: Date, other: Date) => v.equals(other);

/**
 * Add a duration. Month-end overflow constrains by default. Pass `{ overflow: "reject" }` to fail instead.
 *
 * @param v - Starting value.
 * @param duration - A Temporal duration, duration fields or ISO duration string.
 * @returns A new value or a {@link DateError} for invalid arithmetic.
 * @example
 * ```ts
 * const v = Date.parse("2024-01-31").unwrap();
 * Date.add(v, { months: 1 });                          // Ok(2024-02-29): clamped to month end
 * Date.add(v, { months: 1 }, { overflow: "reject" });  // Err(DateError)
 * ```
 * @category arithmetic
 */
export const add = (v: Date, duration: Temporal.DurationLike, options?: Temporal.OverflowOptions) =>
  run(() => v.add(duration, options));

/**
 * Subtract a duration. Month-end overflow constrains by default. Pass `{ overflow: "reject" }` to fail instead.
 *
 * @param v - Starting value.
 * @param duration - A Temporal duration, duration fields or ISO duration string.
 * @returns A new value or a {@link DateError} for invalid arithmetic.
 * @example
 * ```ts
 * Date.subtract(Date.parse("2024-01-31").unwrap(), { days: 31 }); // Ok(2023-12-31)
 * ```
 * @category arithmetic
 */
export const subtract = (v: Date, duration: Temporal.DurationLike, options?: Temporal.OverflowOptions) =>
  run(() => v.subtract(duration, options));

/**
 * Compute the signed duration from `v` to `other`.
 *
 * The result is negative when `other` is earlier than `v`.
 *
 * @param options - Temporal unit and rounding options.
 * @returns A Temporal duration. Invalid options are a programmer error and throw.
 * @example
 * ```ts
 * const v = Date.parse("2024-01-31").unwrap();
 * const other = Date.parse("2024-03-01").unwrap();
 * Date.until(v, other, { largestUnit: "days" }); // P30D
 * ```
 * @category arithmetic
 */
export const until = (v: Date, other: Date, options?: Parameters<Date["until"]>[1]) =>
  v.until(other, options);

/**
 * Read the ISO calendar date of an instant in a specific zone.
 * @param instant - An instant, zoned date-time or ISO timestamp with an offset or Z.
 * @param timeZone - IANA zone name or numeric UTC offset.
 * @category conversions
 */
export const fromInstant = (instant: Temporal.InstantLike, timeZone: string) =>
  run(() => Temporal.Instant.from(instant).toZonedDateTimeISO(timeZone).toPlainDate());
