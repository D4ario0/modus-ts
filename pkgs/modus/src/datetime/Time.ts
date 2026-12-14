/**
 * Wall-clock times without a date or time zone, such as an opening hour. Values are immutable
 * Temporal `PlainTime` objects with nanosecond precision.
 *
 * - Construct with {@link make} or {@link parse}. Invalid times such as `25:00` are an `Err`.
 * - {@link add} and {@link subtract} wrap around midnight, because a time has no date to carry into.
 * - {@link until} does not wrap: `23:30` to `01:00` is `-PT22H30M`, not two and a half hours.
 *
 * @example
 * ```ts
 * import { Time } from "modus.ts";
 *
 * const closing = Time.parse("23:30").unwrap();
 * Time.add(closing, { hours: 1 }).unwrap();  // 00:30:00, wrapped past midnight
 * Time.format(closing, { smallestUnit: "minute" }).unwrap(); // "23:30"
 * Time.parse("25:00");                       // Err(TimeError)
 * ```
 * @module
 */
import { TaggedError } from "../internal/result.ts";
import { Temporal, attempt } from "../internal/temporal.ts";

/** A native or polyfilled `Temporal.PlainTime` from the active runtime.
 * @category model
 */
export type Time = Temporal.PlainTime;

/** A Temporal operation failed. The underlying exception is available as `cause`.
 * @category errors
 */
export class TimeError extends TaggedError("Time.TimeError")<{
  cause: unknown;
  message: string;
}> {}

const run = attempt(TimeError);

/**
 * Recognize values created by the active Temporal implementation.
 *
 * @example
 * ```ts
 * Time.isTime(Time.parse("15:30").unwrap()); // true
 * ```
 * @category predicates
 */
export const isTime = (v: unknown): v is Time => v instanceof Temporal.PlainTime;

/**
 * Construct a value using Temporal conversion rules. Out-of-range fields are rejected by default.
 *
 * @param v - A Temporal value, field object or ISO string accepted by `Temporal.PlainTime.from`.
 * @param options - Set `overflow` to `"constrain"` to clamp out-of-range object fields.
 * @returns The converted value or a {@link TimeError}.
 * @example
 * ```ts
 * Time.make({ hour: 15, minute: 30 }).unwrap();
 * ```
 * @category constructors
 */
export const make = (v: Temporal.PlainTimeLike, options?: Temporal.OverflowOptions) =>
  run(() => Temporal.PlainTime.from(v, { overflow: options?.overflow ?? "reject" }));

/**
 * Parse ISO text using `Temporal.PlainTime.from`. Only the plain components are retained.
 *
 * @param text - ISO text such as `"15:30:00"`.
 * @returns The parsed value or a {@link TimeError} for invalid input.
 * @example
 * ```ts
 * Time.parse("15:30");    // Ok(15:30:00)
 * Time.parse("25:00");    // Err(TimeError)
 * ```
 * @category decoding
 */
export const parse = (text: string) => make(text);

/**
 * Read the current ISO time in a time zone.
 * @param timeZone - IANA zone name or numeric offset. Defaults to the runtime's local zone.
 * @returns The current value or a {@link TimeError} for an invalid zone.
 * @example
 * ```ts
 * Time.now("UTC").unwrap();
 * ```
 * @category constructors
 */
export const now = (timeZone?: string) => run(() => Temporal.Now.plainTimeISO(timeZone));

/**
 * Format ISO text using Temporal's calendar or precision settings where applicable.
 *
 * @param v - Value to format.
 * @param options - Options accepted by `Temporal.PlainTime.toString`.
 * @returns ISO text or a {@link TimeError} for invalid formatting options.
 * @example
 * ```ts
 * const v = Time.parse("23:30").unwrap();
 * Time.format(v);                                // Ok("23:30:00")
 * Time.format(v, { smallestUnit: "minute" });    // Ok("23:30")
 * ```
 * @category encoding
 */
export const format = (v: Time, options?: Parameters<Time["toString"]>[0]) => run(() => v.toString(options));

/**
 * Order two values chronologically. Returns -1, 0 or 1.
 *
 * @example
 * ```ts
 * Time.compare(Time.parse("23:30").unwrap(), Time.parse("08:00").unwrap()); // 1
 * ```
 * @category comparison
 */
export const compare = (v: Time, other: Time) => Temporal.PlainTime.compare(v, other);

/**
 * Test Temporal equality.
 *
 * @example
 * ```ts
 * Time.equals(Time.parse("08:00").unwrap(), Time.parse("08:00:00").unwrap()); // true
 * ```
 * @category comparison
 */
export const equals = (v: Time, other: Time) => v.equals(other);

/**
 * Add a duration. Clock arithmetic wraps at midnight.
 *
 * @param v - Starting value.
 * @param duration - A Temporal duration, duration fields or ISO duration string.
 * @returns A new value or a {@link TimeError} for invalid arithmetic.
 * @example
 * ```ts
 * Time.add(Time.parse("23:30").unwrap(), { hours: 1 }); // Ok(00:30:00)
 * ```
 * @category arithmetic
 */
export const add = (v: Time, duration: Temporal.DurationLike) =>
  run(() => v.add(duration));

/**
 * Subtract a duration. Clock arithmetic wraps at midnight.
 *
 * @param v - Starting value.
 * @param duration - A Temporal duration, duration fields or ISO duration string.
 * @returns A new value or a {@link TimeError} for invalid arithmetic.
 * @example
 * ```ts
 * Time.subtract(Time.parse("00:15").unwrap(), { minutes: 30 }); // Ok(23:45:00)
 * ```
 * @category arithmetic
 */
export const subtract = (v: Time, duration: Temporal.DurationLike) =>
  run(() => v.subtract(duration));

/**
 * Compute the signed duration from `v` to `other`.
 *
 * The difference does not wrap past midnight, so an earlier `other` gives a negative duration.
 *
 * @param options - Temporal unit and rounding options.
 * @returns A Temporal duration or a {@link TimeError} if the difference cannot be computed.
 * @example
 * ```ts
 * Time.until(Time.parse("08:00").unwrap(), Time.parse("17:30").unwrap()); // Ok(PT9H30M)
 * ```
 * @category arithmetic
 */
export const until = (v: Time, other: Time, options?: Parameters<Time["until"]>[1]) =>
  run(() => v.until(other, options));
