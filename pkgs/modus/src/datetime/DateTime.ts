/**
 * Local date-times without a time zone, such as "the meeting is at 21:00 on 29 February".
 * Values are immutable Temporal `PlainDateTime` objects.
 *
 * A local date-time is a clock reading, not a moment. To say *when* it happens, give it a zone
 * with {@link toInstant} or {@link toZoned}. To see an exact moment on a clock, use {@link fromInstant}.
 *
 * Local times can be skipped or repeated around daylight-saving changes. By default Temporal
 * picks an answer (`"compatible"`). Pass `{ disambiguation: "reject" }` to get an error instead.
 *
 * @example
 * ```ts
 * import { Date as CalendarDate, DateTime, Result, Time } from "modus.ts";
 *
 * const meeting = Result.gen(function* () {
 *   const day = yield* CalendarDate.parse("2024-02-29");
 *   const clock = yield* Time.parse("21:00");
 *   const local = DateTime.combine(day, clock);
 *   const instant = yield* DateTime.toInstant(local, "America/Mexico_City");
 *   return Result.ok(instant.toString());
 * });
 *
 * if (meeting.isOk()) console.log(meeting.value); // "2024-03-01T03:00:00Z"
 * ```
 * @module
 */
import { TaggedError } from "../internal/result.ts";
import { Temporal, attempt } from "../internal/temporal.ts";

/** A native or polyfilled `Temporal.PlainDateTime` from the active runtime.
 * @category model
 */
export type DateTime = Temporal.PlainDateTime;

/** A Temporal operation failed. The underlying exception is available as `cause`.
 * @category errors
 */
export class DateTimeError extends TaggedError("DateTime.DateTimeError")<{
  cause: unknown;
  message: string;
}> {}

const run = attempt(DateTimeError);

/**
 * Recognize values created by the active Temporal implementation.
 *
 * @example
 * ```ts
 * DateTime.isDateTime(DateTime.parse("2024-02-29T15:30").unwrap()); // true
 * ```
 * @category predicates
 */
export const isDateTime = (v: unknown): v is DateTime => v instanceof Temporal.PlainDateTime;

/**
 * Construct a value using Temporal conversion rules. Out-of-range fields are rejected by default.
 *
 * @param v - A Temporal value, field object or ISO string accepted by `Temporal.PlainDateTime.from`.
 * @param options - Set `overflow` to `"constrain"` to clamp out-of-range object fields.
 * @returns The converted value or a {@link DateTimeError}.
 * @example
 * ```ts
 * DateTime.make({ year: 2024, month: 2, day: 29, hour: 15, minute: 30 }).unwrap();
 * ```
 * @category constructors
 */
export const make = (v: Temporal.PlainDateTimeLike, options?: Temporal.OverflowOptions) =>
  run(() => Temporal.PlainDateTime.from(v, { overflow: options?.overflow ?? "reject" }));

/**
 * Parse ISO text using `Temporal.PlainDateTime.from`. Only the plain components are retained.
 * Use {@link fromInstant} for offset-bearing timestamps that need a time zone conversion.
 *
 * @param text - ISO text such as `"2024-02-29T15:30:00"`.
 * @returns The parsed value or a {@link DateTimeError} for invalid input.
 * @example
 * ```ts
 * DateTime.parse("2024-02-29T15:30"); // 
 * DateTime.parse("2024-02-29T15:30Z"); // Err(DateTimeError): a Z needs a zone, use fromInstant
 * ```
 * @category decoding
 */
export const parse = (text: string) => make(text);

/**
 * Read the current ISO date and time in a time zone.
 * @param timeZone - IANA zone name or numeric offset. Defaults to the runtime's local zone.
 * @returns The current value or a {@link DateTimeError} for an invalid zone.
 * @example
 * ```ts
 * DateTime.now("UTC").unwrap();
 * ```
 * @category constructors
 */
export const now = (timeZone?: string) => run(() => Temporal.Now.plainDateTimeISO(timeZone));

/**
 * Test whether text parses as a valid value. Use it where only a yes or no is needed, such as a
 * schema refinement. Use {@link parse} when you need the value or the error.
 *
 * @example
 * ```ts
 * DateTime.isValid("2024-02-29T15:30"); // true
 * DateTime.isValid("nope");       // false
 * ```
 * @category predicates
 */
export const isValid = (text: string): boolean => parse(text).isOk();

/**
 * Format ISO text using Temporal's calendar or precision settings where applicable.
 *
 * @param v - Value to format.
 * @param options - Options accepted by `Temporal.PlainDateTime.toString`.
 * @returns ISO text. Invalid options are a programmer error and throw.
 * @example
 * ```ts
 * DateTime.format(DateTime.parse("2024-02-29T15:30").unwrap()); // "2024-02-29T15:30:00"
 * ```
 * @category encoding
 */
export const format = (v: DateTime, options?: Parameters<DateTime["toString"]>[0]) => v.toString(options);

/**
 * Order two values chronologically. Returns -1, 0 or 1.
 *
 * @example
 * ```ts
 * const a = DateTime.parse("2024-02-29T09:00").unwrap();
 * const b = DateTime.parse("2024-02-29T17:00").unwrap();
 * DateTime.compare(a, b); // -1
 * ```
 * @category comparison
 */
export const compare = (v: DateTime, other: DateTime) => Temporal.PlainDateTime.compare(v, other);

/**
 * Test Temporal equality, including the calendar.
 *
 * @example
 * ```ts
 * DateTime.equals(a, DateTime.parse("2024-02-29T09:00").unwrap()); // true
 * ```
 * @category comparison
 */
export const equals = (v: DateTime, other: DateTime) => v.equals(other);

/**
 * Add a duration. Month-end overflow constrains by default. Pass `{ overflow: "reject" }` to fail instead.
 *
 * @param v - Starting value.
 * @param duration - A Temporal duration, duration fields or ISO duration string.
 * @returns A new value or a {@link DateTimeError} for invalid arithmetic.
 * @example
 * ```ts
 * const v = DateTime.parse("2024-01-31T10:00").unwrap();
 * DateTime.add(v, { months: 1 }); // Ok(2024-02-29T10:00:00)
 * ```
 * @category arithmetic
 */
export const add = (v: DateTime, duration: Temporal.DurationLike, options?: Temporal.OverflowOptions) =>
  run(() => v.add(duration, options));

/**
 * Subtract a duration. Month-end overflow constrains by default. Pass `{ overflow: "reject" }` to fail instead.
 *
 * @param v - Starting value.
 * @param duration - A Temporal duration, duration fields or ISO duration string.
 * @returns A new value or a {@link DateTimeError} for invalid arithmetic.
 * @example
 * ```ts
 * DateTime.subtract(DateTime.parse("2024-03-01T10:00").unwrap(), { hours: 12 }); // Ok(2024-02-29T22:00:00)
 * ```
 * @category arithmetic
 */
export const subtract = (v: DateTime, duration: Temporal.DurationLike, options?: Temporal.OverflowOptions) =>
  run(() => v.subtract(duration, options));

/**
 * Compute the signed duration from `v` to `other`.
 *
 * @param options - Temporal unit and rounding options.
 * @returns A Temporal duration. Invalid options are a programmer error and throw.
 * @example
 * ```ts
 * const start = DateTime.parse("2024-02-29T10:00").unwrap();
 * const end = DateTime.parse("2024-03-01T12:30").unwrap();
 * DateTime.until(start, end, { largestUnit: "hours" }); // PT26H30M
 * ```
 * @category arithmetic
 */
export const until = (v: DateTime, other: DateTime, options?: Parameters<DateTime["until"]>[1]) =>
  v.until(other, options);

/**
 * Combine a calendar date and a clock time without consulting the system time zone.
 *
 * @param date - Calendar date to preserve.
 * @param time - Clock time. Defaults to midnight.
 * @returns A local date-time in the date's calendar.
 * @example
 * ```ts
 * const day = CalendarDate.parse("2024-02-29").unwrap();
 * DateTime.combine(day, Time.parse("15:30").unwrap()); // 2024-02-29T15:30:00
 * DateTime.combine(day);                               // 2024-02-29T00:00:00
 * ```
 * @category constructors
 */
export const combine = (date: Temporal.PlainDate, time?: Temporal.PlainTime) =>
  date.toPlainDateTime(time);

/**
 * Extract the calendar date without shifting time zones.
 *
 * @example
 * ```ts
 * DateTime.toDate(DateTime.parse("2024-02-29T15:30").unwrap()); // 2024-02-29
 * ```
 * @category conversions
 */
export const toDate = (v: DateTime) => v.toPlainDate();

/**
 * Extract the clock time with nanosecond precision.
 *
 * @example
 * ```ts
 * DateTime.toTime(DateTime.parse("2024-02-29T15:30").unwrap()); // 15:30:00
 * ```
 * @category conversions
 */
export const toTime = (v: DateTime) => v.toPlainTime();

/**
 * Interpret a local clock reading in an explicit time zone.
 * @param v - Local date and time.
 * @param timeZone - IANA name or UTC offset.
 * @param options - Temporal defaults to `"compatible"`, choosing the earlier instant in a repeated
 *   hour and shifting forward across a gap. Use `"reject"` to report either case as an error.
 * @returns A zoned date-time or a {@link DateTimeError}.
 * @example
 * ```ts
 * // 02:30 on 27 October 2024 happens twice in Paris: clocks fall back from 03:00 to 02:00.
 * const local = DateTime.parse("2024-10-27T02:30").unwrap();
 * DateTime.toZoned(local, "Europe/Paris", { disambiguation: "later" }).unwrap();
 * // 2024-10-27T02:30:00+01:00[Europe/Paris]
 * ```
 * @category conversions
 */
export const toZoned = (v: DateTime, timeZone: string, options?: Temporal.DisambiguationOptions) =>
  run(() => v.toZonedDateTime(timeZone, options));

/**
 * Resolve a local date-time to an exact instant in the supplied zone.
 *
 * @param options - Same disambiguation rules as {@link toZoned}.
 * @returns A Temporal instant or a {@link DateTimeError}.
 * @example
 * ```ts
 * // 02:30 on 31 March 2024 does not exist in Paris: clocks jump from 02:00 to 03:00.
 * const gap = DateTime.parse("2024-03-31T02:30").unwrap();
 * DateTime.toInstant(gap, "Europe/Paris");                              // Ok(2024-03-31T01:30:00Z): shifted forward
 * DateTime.toInstant(gap, "Europe/Paris", { disambiguation: "reject" }); // Err(DateTimeError)
 * ```
 * @category conversions
 */
export const toInstant = (v: DateTime, timeZone: string, options?: Temporal.DisambiguationOptions) =>
  run(() => v.toZonedDateTime(timeZone, options).toInstant());

/**
 * Convert an instant to the local ISO date-time in a specific zone.
 * @param instant - An instant, zoned date-time or ISO timestamp with an offset or Z.
 * @param timeZone - IANA name or UTC offset for the resulting clock reading.
 * @returns A local date-time or a {@link DateTimeError}.
 * @example
 * ```ts
 * DateTime.fromInstant("2024-03-01T03:00Z", "America/Mexico_City")
 *   .andThen(DateTime.format).unwrap(); // "2024-02-29T21:00:00"
 * ```
 * @category conversions
 */
export const fromInstant = (instant: Temporal.InstantLike, timeZone: string) =>
  run(() => Temporal.Instant.from(instant).toZonedDateTimeISO(timeZone).toPlainDateTime());
