/**
 * Parse text into standard Temporal values. Use the returned values directly
 * for formatting, comparison, time zone conversion and arithmetic.
 *
 * @example
 * ```ts
 * import { DateTime } from "modus.ts";
 *
 * const date = DateTime.parseDate("2024-02-29");
 * if (date.ok) date.value.add({ days: 1 }).toString(); // "2024-03-01"
 * ```
 * @module
 */
import { Result } from "../Result/Result.ts";
import { Temporal } from "./Temporal.ts";
import * as Errors from "./Errors.ts";
import { parseDurationText } from "./_duration.ts";

export * from "./Errors.ts";

function parser<T, E extends Error>(
  ErrorType: new (fields: { input: string; message: string; cause: unknown }) => E,
  parse: (input: string) => T,
) {
  return (input: string): Result<T, E> => Result.try(
    () => parse(input),
    cause => new ErrorType({
      input,
      message: cause instanceof Error ? cause.message : "Temporal parsing failed",
      cause,
    }),
  );
}

/**
 * Parse a calendar date, such as `2024-02-29`.
 *
 * @returns `DateError` if the input cannot be parsed, including the original text and cause.
 *
 * @category parsing
 */
export const parseDate = /* @__PURE__ */ (() => parser(Errors.DateError, Temporal.PlainDate.from))();

/**
 * Parse a wall-clock time, such as `14:30`.
 *
 * @returns `TimeError` if the input cannot be parsed, including the original text and cause.
 *
 * @category parsing
 */
export const parseTime = /* @__PURE__ */ (() => parser(Errors.TimeError, Temporal.PlainTime.from))();

/**
 * Parse a local date and time without assigning a time zone.
 *
 * @returns `DateTimeError` if the input cannot be parsed, including the original text and cause.
 *
 * @category parsing
 */
export const parseDateTime = /* @__PURE__ */ (() => parser(Errors.DateTimeError, Temporal.PlainDateTime.from))();

/**
 * Parse a date and time with a bracketed zone, such as `2024-02-29T14:30[America/Guayaquil]`.
 *
 * @returns `ZonedDateTimeError` if the input cannot be parsed, including the original text and cause.
 *
 * @category parsing
 */
export const parseZonedDateTime = /* @__PURE__ */ (() => parser(Errors.ZonedDateTimeError, Temporal.ZonedDateTime.from))();

/**
 * Parse an exact instant with a UTC designator or numeric offset.
 *
 * @returns `InstantError` if the input cannot be parsed, including the original text and cause.
 *
 * @category parsing
 */
export const parseInstant = /* @__PURE__ */ (() => parser(Errors.InstantError, Temporal.Instant.from))();

/**
 * Parse an ISO duration or a signed sequence of elapsed units, such as
 * `5 minutes`, `-1h30m` or `1.5 seconds`. Units run from weeks to nanoseconds.
 * A human-readable day is 24 hours. Use `P1D` for a calendar day.
 *
 * @returns `DurationError` if the input cannot be parsed, including the original text and cause.
 *
 * @category parsing
 */
export const parseDuration = /* @__PURE__ */ (() => parser(Errors.DurationError, parseDurationText))();
