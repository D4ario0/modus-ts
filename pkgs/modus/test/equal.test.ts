import assert from "node:assert/strict";
import { test } from "node:test";
import { BigDecimal, Duration, Equal, Rational, Temporal, isPanic } from "modus.ts";
import * as equal from "modus.ts/equal";

test("root and subpath compare nested data independent of key order", () => {
  assert.equal(Equal.equals, equal.equals);
  const key = Symbol("key");
  const saved = { active: true, [key]: [NaN, 0, null, { id: 3n }] };
  assert.ok(Equal.equals(saved, { [key]: [NaN, -0, null, { id: 3n }], active: true }));
  assert.ok(!Equal.equals(saved, { ...saved, [key]: [] }));
  assert.ok(!Equal.equals({ a: undefined }, {}));
  assert.ok(!Equal.equals(Array(1), [undefined]));
  assert.ok(!Equal.equals([], Array(1)));
  assert.ok(!Equal.equals([1, 2], [2, 1]));
  assert.ok(!Equal.equals(Object.create(null), {}));
  assert.ok(!Equal.equals("1", 1));
  assert.ok(!Equal.equals(null, {}));
});

test("cycles terminate, shared data is checked against every counterpart, and edits are visible", () => {
  const a: unknown[] = [1], b: unknown[] = [1];
  a.push(a);
  b.push(b);
  assert.ok(Equal.equals(a, b));
  b[0] = 2;
  assert.ok(!Equal.equals(a, b));
  const shared = { id: 1 };
  assert.ok(Equal.equals([shared, shared], [{ id: 1 }, { id: 1 }]));
  assert.ok(!Equal.equals([shared, shared], [{ id: 2 }, { id: 1 }]));
  let x: unknown = 1, y: unknown = 1;
  for (let i = 0; i < 10000; i++) { x = [x]; y = [y]; }
  assert.ok(Equal.equals(x, y));
});

test("value types use domain equality", () => {
  const decimal = BigDecimal.parse("1.00").unwrap();
  assert.ok(Equal.equals(decimal, BigDecimal.parse("1").unwrap()));
  assert.ok(!Equal.equals(decimal, { ...decimal }));
  assert.ok(Equal.equals(Rational.parse("2/4").unwrap(), Rational.parse("1/2").unwrap()));
  assert.ok(Equal.equals(Duration.minutes(1), Duration.seconds(60)));
  assert.ok(!Equal.equals(Duration.hours(1), Duration.seconds(60)));
  assert.ok(Equal.equals(new Uint8Array([1]), new Uint8Array([1])));
  assert.ok(!Equal.equals(new Uint8Array([1]), new Uint8Array([2])));
  assert.ok(Equal.equals(new Date(0), new Date(0)));
  assert.ok(!Equal.equals(/x/i, /x/));
  const instant = Temporal.Instant.fromEpochMilliseconds(0);
  assert.ok(Equal.equals(instant, Temporal.Instant.fromEpochMilliseconds(0)));
  assert.ok(!Equal.equals(instant, Temporal.Instant.fromEpochMilliseconds(1)));
  assert.ok(Equal.equals(Temporal.PlainDate.from("2026-01-01"), Temporal.PlainDate.from("2026-01-01")));
});

test("native membership for maps and sets, structural map values", () => {
  const k = {};
  assert.ok(Equal.equals(new Map([[k, [1]]]), new Map([[k, [1]]])));
  assert.ok(!Equal.equals(new Map([[k, undefined]]), new Map([[{}, undefined]])));
  assert.ok(Equal.equals(new Set([1, k]), new Set([k, 1])));
  assert.ok(!Equal.equals(new Set([k]), new Set([{}])));
});

test("custom comparison, identity fallback and callback defects", () => {
  class Product implements Equal.Equal {
    sku = "ABC";
    [Equal.symbol](v: unknown) { return v instanceof Product && this.sku === v.sku; }
  }
  class Other {}
  assert.ok(Equal.isEqual(new Product()));
  assert.ok(Equal.equals(new Product(), new Product()));
  assert.ok(!Equal.equals(new Other(), new Other()));
  const sameItem = Equal.by((v: { sku: string; stock: number }) => v.sku);
  assert.ok(sameItem({ sku: "A", stock: 1 }, { sku: "A", stock: 2 }));
  assert.throws(() => Equal.by(() => { throw Error(); })(1, 2), isPanic);
});
