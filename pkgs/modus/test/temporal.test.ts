import assert from "node:assert/strict";
import { test } from "node:test";
import { Date as CalendarDate, Time, DateTime, Instant, Temporal } from "modus.ts";
import * as date from "modus.ts/date";
import * as time from "modus.ts/time";
import * as datetime from "modus.ts/datetime";
import * as instant from "modus.ts/instant";

test("root and subpaths use the same native-first constructors", () => {
  assert.equal(CalendarDate.parse, date.parse);
  assert.equal(Time.parse, time.parse);
  assert.equal(DateTime.parse, datetime.parse);
  assert.equal(Instant.fromEpochMilliseconds, instant.fromEpochMilliseconds);
  if ("Temporal" in globalThis) assert.equal(Temporal, globalThis.Temporal);
  const d = CalendarDate.today("UTC").unwrap();
  const t = Time.now("UTC").unwrap();
  const dt = DateTime.now("UTC").unwrap();
  assert.ok(d instanceof Temporal.PlainDate && CalendarDate.isDate(d));
  assert.ok(t instanceof Temporal.PlainTime && Time.isTime(t));
  assert.ok(dt instanceof Temporal.PlainDateTime && DateTime.isDateTime(dt));
  assert.ok(!CalendarDate.isDate(new Date()) && !Time.isTime(dt) && !DateTime.isDateTime(d));
  assert.ok(CalendarDate.today("Invalid/Zone").isErr());
  assert.ok(Time.now("Invalid/Zone").isErr());
  assert.ok(DateTime.now("Invalid/Zone").isErr());
});

test("date construction rejects invalid dates and arithmetic can constrain month ends", () => {
  const bad = CalendarDate.make({ year: 2023, month: 2, day: 29 });
  assert.ok(bad.isErr() && bad.error instanceof CalendarDate.DateError);
  assert.ok(CalendarDate.parse("2023-02-29").isErr());
  const jan = CalendarDate.parse("2024-01-31").unwrap();
  const feb = CalendarDate.add(jan, { months: 1 }).unwrap();
  assert.equal(CalendarDate.format(feb), "2024-02-29");
  assert.ok(CalendarDate.add(jan, "P1M", { overflow: "reject" }).isErr());
  assert.equal(CalendarDate.until(jan, feb).days, 29);
  assert.equal(CalendarDate.compare(jan, feb), -1);
  assert.ok(CalendarDate.equals(jan, CalendarDate.subtract(feb, "P29D").unwrap()));
});

test("time wraps at midnight without rounding nanoseconds", () => {
  assert.ok(Time.parse("24:00").isErr());
  const bad = Time.make({ minute: 60 });
  assert.ok(bad.isErr() && bad.error instanceof Time.TimeError);
  const last = Time.parse("23:59:59.999999999").unwrap();
  const midnight = Time.add(last, { nanoseconds: 1 });
  assert.equal(Time.format(midnight), "00:00:00");
  assert.ok(Time.equals(last, Time.subtract(midnight, { nanoseconds: 1 })));
  assert.equal(Time.compare(last, midnight), 1);
  assert.equal(Time.until(midnight, last).nanoseconds, 999);
});

test("local components round-trip across midnight", () => {
  const d = CalendarDate.parse("2024-02-29").unwrap();
  const t = Time.parse("23:30").unwrap();
  const dt = DateTime.combine(d, t);
  assert.ok(CalendarDate.equals(DateTime.toDate(dt), d));
  assert.ok(Time.equals(DateTime.toTime(dt), t));
  const next = DateTime.add(dt, "PT1H").unwrap();
  assert.equal(DateTime.format(next), "2024-03-01T00:30:00");
  assert.equal(DateTime.compare(dt, next), -1);
  assert.equal(DateTime.until(dt, next).hours, 1);
  assert.ok(DateTime.equals(dt, DateTime.subtract(next, "PT1H").unwrap()));
  assert.ok(DateTime.make({ year: 2024, month: 2, day: 30 }).isErr());
});

test("instant conversion respects offsets and explicit DST disambiguation", () => {
  const local = DateTime.fromInstant("2024-03-01T02:00Z", "America/Guayaquil").unwrap();
  assert.equal(DateTime.format(local), "2024-02-29T21:00:00");
  assert.equal(DateTime.toInstant(local, "-05:00").unwrap().toString(), "2024-03-01T02:00:00Z");
  const zone = "America/New_York";
  const gap = DateTime.parse("2024-03-10T02:30").unwrap();
  const bad = DateTime.toZoned(gap, zone, { disambiguation: "reject" });
  assert.ok(bad.isErr() && bad.error instanceof DateTime.DateTimeError);
  const fold = DateTime.parse("2024-11-03T01:30").unwrap();
  const early = DateTime.toInstant(fold, zone, { disambiguation: "earlier" }).unwrap();
  const late = DateTime.toInstant(fold, zone, { disambiguation: "later" }).unwrap();
  assert.equal(late.epochMilliseconds - early.epochMilliseconds, 3600000);
});


test("injected milliseconds format with the offset at the instant", () => {
  const timeZone = "America/Guayaquil";
  const v = Instant.fromEpochMilliseconds(54_000_123).unwrap();
  assert.ok(v instanceof Temporal.Instant);
  assert.ok(Instant.isInstant(Temporal.Instant.from("1970-01-01T15:00Z")));
  assert.equal(Instant.format(v).unwrap(), "1970-01-01T15:00:00.123Z");
  assert.equal(Instant.format(v, { timeZone, smallestUnit: "second" }).unwrap(), "1970-01-01T10:00:00-05:00");
  const midnight = Instant.fromEpochMilliseconds(0).unwrap();
  const day = Instant.toDate(midnight, timeZone).unwrap();
  assert.ok(day instanceof Temporal.PlainDate);
  assert.equal(day.toString(), "1969-12-31");
  assert.ok(day.equals(CalendarDate.fromInstant("1970-01-01T00:00Z", timeZone).unwrap()));
  assert.equal(Instant.toDate(midnight, "UTC").unwrap().toString(), "1970-01-01");
});

test("invalid clock readings and zones return typed errors", () => {
  for (const ms of [NaN, Infinity, 0.5, 8_640_000_000_000_001]) {
    const result = Instant.fromEpochMilliseconds(ms);
    assert.ok(result.isErr() && result.error instanceof Instant.InstantError);
  }
  const v = Temporal.Instant.fromEpochMilliseconds(-1);
  assert.ok(Instant.format(v, { timeZone: "Invalid/Zone" }).isErr());
  assert.ok(Instant.toDate(v, "Invalid/Zone").isErr());
  assert.ok(CalendarDate.fromInstant(v, "Invalid/Zone").isErr());
});

test("isValid answers with a plain boolean", () => {
  assert.equal(CalendarDate.isValid("2024-02-29"), true);
  assert.equal(CalendarDate.isValid("2024-02-30"), false);
  assert.equal(DateTime.isValid("2024-02-29T15:30"), true);
  assert.equal(DateTime.isValid("2024-02-29T25:00"), false);
});
