import assert from "node:assert/strict";
import { test } from "node:test";
import { Duration as D, Temporal, isPanic } from "modus.ts";
import * as duration from "modus.ts/duration";

test("unit constructors and conversions share one immutable representation", () => {
  assert.equal(D.seconds, duration.seconds);
  const week = D.weeks(1);
  assert.ok(D.isDuration(week) && Object.isFrozen(week));
  assert.ok(!D.isDuration({ nanoseconds: 1n }));
  assert.equal(D.toWeeks(D.days(7)), 1);
  assert.equal(D.toDays(week), 7);
  assert.equal(D.toHours(week), 168);
  assert.equal(D.toMinutes(D.hours(1)), 60);
  assert.equal(D.toSeconds(D.minutes(1)), 60);
  assert.equal(D.toMillis(D.seconds(5)), 5000);
  assert.equal(D.toMicros(D.millis(-1)), -1000);
  assert.equal(D.toNanos(D.micros(3)), 3000n);
  assert.equal(D.toMillis(D.nanos(1)), 0.000001);
  for (const n of [NaN, Infinity, 0.1, 2 ** 53]) assert.ok(D.make(n, "s").isErr());
  assert.throws(() => D.hours(NaN), isPanic);
});

test("parse exact decimal quantities and round-trip signed composite spans", () => {
  assert.equal(D.format(D.seconds(90)), "1m 30s");
  assert.equal(D.format(D.zero), "0s");
  assert.equal(D.toMillis(D.parse("5 minutes").unwrap()), 300000);
  assert.equal(D.toSeconds(D.parse(" -1H30m ").unwrap()), -5400);
  assert.equal(D.toNanos(D.parse("+0.001 µs").unwrap()), 1n);
  const text = "-1w 2d 3h 4m 5s 6ms 7us 8ns";
  assert.equal(D.format(D.parse(text).unwrap()), text);
  const huge = D.nanos(2n ** 100n + 1n);
  assert.ok(D.equals(D.parse(D.format(huge)).unwrap(), huge));
  for (const input of ["", "-", "5", "1 month", "Infinity", "1s!", "1h -5m", "0.1ns"]) {
    const result = D.parse(input);
    assert.ok(result.isErr() && result.error instanceof D.DurationError);
  }
});

test("arithmetic and comparison preserve exact nanoseconds", () => {
  const a = D.nanos(2n ** 80n);
  const b = D.add(a, D.nanos(1));
  assert.equal(D.compare(a, b), -1);
  assert.equal(D.min(a, b), a);
  assert.equal(D.max(a, b), b);
  assert.ok(D.isNegative(D.subtract(a, b)));
  assert.ok(D.isZero(D.subtract(a, a)));
  assert.equal(D.clamp(D.zero, a, b), a);
  assert.throws(() => D.clamp(a, b, a), RangeError);
  assert.ok(D.equals(D.divide(D.multiply(b, -3).unwrap(), -3n).unwrap(), b));
  assert.ok(D.multiply(a, 0.5).isErr());
  assert.ok(D.divide(b, 2).isErr());
  assert.ok(D.divide(a, 0).isErr());
});

test("Temporal conversions keep fixed days and reject calendar-dependent or oversized spans", () => {
  const v = D.fromTemporal({ days: -1, nanoseconds: -1 }).unwrap();
  const t = D.toTemporal(v).unwrap();
  assert.ok(t instanceof Temporal.Duration);
  assert.equal(t.days, 0);
  assert.equal(t.seconds, -86400);
  assert.ok(D.equals(D.fromTemporal(t).unwrap(), v));
  assert.ok(D.fromTemporal({ months: 1 }).isErr());
  assert.ok(D.fromTemporal({ years: 1 }).isErr());
  assert.ok(D.toTemporal(D.seconds(2n ** 53n)).isErr());
});
