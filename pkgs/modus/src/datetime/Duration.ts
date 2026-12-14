/**
 * Signed spans of elapsed time. Days always contain 24 hours and weeks contain seven days.
 * Use calendar arithmetic for months, years and local days across clock changes.
 *
 * @example
 * ```ts
 * import { Duration } from "modus.ts";
 * Duration.format(Duration.seconds(90)); // "1m 30s"
 * Duration.toMillis(Duration.parse("5 minutes").unwrap()); // 300000
 * ```
 * @module
 */
import { TaggedError } from "../internal/result.ts";
import { Temporal, attempt } from "../internal/temporal.ts";
import { magnitude, order, quotient } from "../num/internal/arithmetic.ts";

class Span {
  declare private readonly brand: void;
  readonly nanoseconds: bigint;
  constructor(value: bigint) {
    this.nanoseconds = value;
    Object.freeze(this);
  }
}

/** Immutable, exact count of nanoseconds. */
export type Duration = Span;

/** Invalid input, inexact arithmetic or an unsupported Temporal value. */
export class DurationError extends TaggedError("Duration.DurationError")<{
  cause: unknown;
  message: string;
}> {}

const run = attempt(DurationError);
const units = {
  w: 604_800_000_000_000n, d: 86_400_000_000_000n, h: 3_600_000_000_000n,
  m: 60_000_000_000n, s: 1_000_000_000n, ms: 1_000_000n, us: 1_000n, ns: 1n,
} as const;

/** Short unit names, from weeks to nanoseconds. */
export type Unit = keyof typeof units;
const ordered = Object.keys(units) as Unit[];

export const zero: Duration = new Span(0n);
export const isDuration = (v: unknown): v is Duration => v instanceof Span;
export const isZero = (v: Duration) => v.nanoseconds === 0n;
export const isNegative = (v: Duration) => v.nanoseconds < 0n;

function integer(value: number | bigint) {
  if (typeof value === "bigint") return value;
  if (!Number.isSafeInteger(value)) throw new RangeError("Expected a safe integer or bigint");
  return BigInt(value);
}

/** Checked construction for dynamic whole-unit counts. Use parse for decimal text. */
export const make = (value: number | bigint, unit: Unit) =>
  run(() => new Span(integer(value) * units[unit]));

/** Shortcuts for known whole counts. Invalid numbers panic. Use make for unchecked inputs. */
const constructorFor = (unit: Unit) => (value: number | bigint): Duration => make(value, unit).unwrap();
export const nanos = constructorFor("ns");
export const micros = constructorFor("us");
export const millis = constructorFor("ms");
export const seconds = constructorFor("s");
export const minutes = constructorFor("m");
export const hours = constructorFor("h");
export const days = constructorFor("d");
export const weeks = constructorFor("w");

/** Exact conversion. Other unit conversions return potentially rounded numbers. */
export const toNanos = (v: Duration) => v.nanoseconds;
const total = (unit: Unit) => (v: Duration) => {
  const scale = units[unit];
  return Number(v.nanoseconds / scale) + Number(v.nanoseconds % scale) / Number(scale);
};
export const toMicros = total("us");
export const toMillis = total("ms");
export const toSeconds = total("s");
export const toMinutes = total("m");
export const toHours = total("h");
export const toDays = total("d");
export const toWeeks = total("w");

export const add = (a: Duration, b: Duration): Duration => new Span(a.nanoseconds + b.nanoseconds);
export const subtract = (a: Duration, b: Duration): Duration => new Span(a.nanoseconds - b.nanoseconds);
export const multiply = (v: Duration, factor: number | bigint) =>
  run(() => new Span(v.nanoseconds * integer(factor)));

/** Reject division by zero and fractional nanoseconds. */
export const divide = (v: Duration, divisor: number | bigint) => run(() => {
  const count = quotient(v.nanoseconds, integer(divisor));
  if (count === undefined) throw new RangeError("Division would lose nanosecond precision");
  return new Span(count);
});

export const compare = (a: Duration, b: Duration) => order(a.nanoseconds, b.nanoseconds);
export const equals = (a: Duration, b: Duration) => compare(a, b) === 0;
export const min = (a: Duration, b: Duration) => compare(a, b) <= 0 ? a : b;
export const max = (a: Duration, b: Duration) => compare(a, b) >= 0 ? a : b;
/** Restrict to `[low, high]`. Inverted bounds are a programmer error and throw. */
export const clamp = (v: Duration, low: Duration, high: Duration) => {
  if (compare(low, high) > 0) throw new RangeError("Lower bound exceeds upper bound");
  return min(max(v, low), high);
};

const names = new Map<string, Unit>();
for (const [unit, name] of [
  ["w", "week"], ["d", "day"], ["h", "hour"], ["m", "minute"],
  ["s", "second"], ["ms", "millisecond"], ["us", "microsecond"], ["ns", "nanosecond"],
] as const) {
  names.set(unit, unit).set(name, unit).set(name + "s", unit);
}
names.set("µs", "us");

/** Parse a leading sign and one or more exact quantities, such as "-1h 30m" or "1.5 seconds". */
export const parse = (input: string) => run(() => {
  const text = input.trim();
  const token = /(\d+)(?:\.(\d+))?\s*([a-zµ]+)\s*/iy;
  token.lastIndex = /^[+-]/.test(text) ? 1 : 0;
  let sum = 0n;
  do {
    const match = token.exec(text);
    if (!match) throw new SyntaxError("Expected a quantity and duration unit");
    const [, whole, fraction = "", name] = match;
    const unit = names.get(name.toLowerCase());
    if (!unit) throw new SyntaxError("Unknown duration unit");
    const count = quotient(BigInt(whole + fraction) * units[unit], 10n ** BigInt(fraction.length));
    if (count === undefined) throw new RangeError("Fractional nanoseconds are unsupported");
    sum += count;
  } while (token.lastIndex < text.length);
  return new Span(text.startsWith("-") ? -sum : sum);
});

/** Compact, lossless text with a single sign for the whole span. */
export function format(v: Duration): string {
  if (isZero(v)) return "0s";
  let remaining = magnitude(v.nanoseconds);
  const parts = [];
  for (const unit of ordered) {
    const count = remaining / units[unit];
    if (count) parts.push(count + unit);
    remaining %= units[unit];
  }
  return (isNegative(v) ? "-" : "") + parts.join(" ");
}

/** Interpret weeks and days as fixed units. Months and years require a calendar. */
export const fromTemporal = (value: Temporal.DurationLike) => run(() => {
  const v = Temporal.Duration.from(value);
  if (v.years || v.months) throw new RangeError("Years and months require a calendar");
  return new Span(integer(v.weeks) * units.w + integer(v.days) * units.d +
    integer(v.hours) * units.h + integer(v.minutes) * units.m + integer(v.seconds) * units.s +
    integer(v.milliseconds) * units.ms + integer(v.microseconds) * units.us + integer(v.nanoseconds));
});

/** Use only clock units so a fixed day stays 24 hours even across daylight saving changes. */
export const toTemporal = (v: Duration) => run(() => Temporal.Duration.from({
  seconds: Number(v.nanoseconds / units.s),
  nanoseconds: Number(v.nanoseconds % units.s),
}));
