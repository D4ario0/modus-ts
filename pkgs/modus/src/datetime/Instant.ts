/**
 * Exact moments on the UTC timeline. An instant has no time zone.
 * Supply a zone when formatting it or reading its calendar date.
 *
 * @example
 * ```ts
 * import { Instant } from "modus-ts";
 *
 * const v = Instant.fromEpochMilliseconds(54_000_000).unwrap();
 * Instant.format(v, { timeZone: "Asia/Tokyo", smallestUnit: "second" })
 *   .unwrap(); // "1970-01-02T00:00:00+09:00"
 * ```
 * @module
 */
import { TaggedError } from "../internal/result.ts";
import { Temporal, attempt } from "../internal/temporal.ts";

/** A native or polyfilled `Temporal.Instant` from the active runtime.
 * @category model
 */
export type Instant = Temporal.Instant;

/** The underlying Temporal exception is available as `cause`.
 * @category errors
 */
export class InstantError extends TaggedError("Instant.InstantError")<{
  cause: unknown;
  message: string;
}> {}

const run = attempt(InstantError);

/** Recognize instants created by the active Temporal implementation.
 * @category predicates
 */
export const isInstant = (v: unknown): v is Instant => v instanceof Temporal.Instant;

/**
 * Construct an instant from a supplied clock reading without reading the system clock.
 * @param ms - Whole milliseconds since 1970-01-01T00:00:00Z.
 * @returns The instant or an {@link InstantError} for invalid or out-of-range input.
 * @category constructors
 */
export const fromEpochMilliseconds = (ms: number) => run(() => Temporal.Instant.fromEpochMilliseconds(ms));

/**
 * Format ISO text in UTC by default. A time zone adds the numeric offset at that instant.
 * @param v - Instant to format.
 * @param options - Time zone, precision and rounding options for `Temporal.Instant.toString`.
 * @category encoding
 */
export const format = (v: Instant, options?: Parameters<Instant["toString"]>[0]) => run(() => v.toString(options));

/**
 * Read the ISO calendar date at an exact moment.
 * @param v - Instant to convert.
 * @param timeZone - IANA zone name or numeric UTC offset.
 * @category conversions
 */
export const toDate = (v: Instant, timeZone: string) => run(() => v.toZonedDateTimeISO(timeZone).toPlainDate());
