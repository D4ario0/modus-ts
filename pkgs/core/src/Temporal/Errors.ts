import { TaggedError } from "../Errors/TaggedError.ts";

/** The original input and the exception raised while parsing it. */
type ParseFailure = { input: string; message: string; cause: unknown };

export class DateError extends /* @__PURE__ */ TaggedError("DateTime.DateError")<ParseFailure> {}
export class TimeError extends /* @__PURE__ */ TaggedError("DateTime.TimeError")<ParseFailure> {}
export class DateTimeError extends /* @__PURE__ */ TaggedError("DateTime.DateTimeError")<ParseFailure> {}
export class ZonedDateTimeError extends /* @__PURE__ */ TaggedError("DateTime.ZonedDateTimeError")<ParseFailure> {}
export class InstantError extends /* @__PURE__ */ TaggedError("DateTime.InstantError")<ParseFailure> {}
export class DurationError extends /* @__PURE__ */ TaggedError("DateTime.DurationError")<ParseFailure> {}
