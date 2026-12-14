import { test } from "node:test";
import assert from "node:assert/strict";
import { Arr, Equal, Map as Maps, Set as Sets, Result, isPanic } from "modus-ts";
import * as direct from "modus-ts/array";

test("array chains snapshot inputs and reuse ordered collection operations", () => {
  const source = ["Ada", "Al", "Lin", "Ada"];
  const names = direct.from(source);
  source.length = 0;
  const distinct = names
    .filter((name) => name.length > 2)
    .map((name) => name.toUpperCase())
    .toSet();
  assert.deepEqual(distinct.toArray(), ["ADA", "LIN"]);
  assert.deepEqual(
    names
      .uniqueBy((x) => x)
      .sortBy((x) => x.length)
      .toArray(),
    ["Al", "Ada", "Lin"],
  );
  assert.equal(names.at(-1), "Ada");
  const copy = names.toArray();
  copy.pop();
  assert.equal(names.length, 4);
  const [short, long] = names.partition((name) => name.length < 3);
  assert.equal(short.only(), "Al");
  assert.deepEqual(long.chunk(2).toArray(), [["Ada", "Lin"], ["Ada"]]);
  assert.deepEqual(
    Arr.make(1, "x", 2)
      .filter((x) => typeof x === "number")
      .map((n) => n * 2)
      .toArray(),
    [2, 4],
  );
  assert.deepEqual(Arr.make("a", "b").zip(Arr.make(1, 2)).toMap().toRecord(), { a: 1, b: 2 });
  assert.deepEqual(
    Arr.empty<number>()
      .append(2)
      .prepend(1)
      .flatMap((n) => [n, n])
      .toArray(),
    [1, 1, 2, 2],
  );
  assert.deepEqual(
    Arr.make(1, 2)
      .traverse((n) => Result.ok(n + 1))
      .unwrap()
      .toArray(),
    [2, 3],
  );
  assert.throws(
    () =>
      names.filter(() => {
        throw Error("bad");
      }),
    isPanic,
  );
});

test("map chains isolate native data and preserve type guards and iteration", () => {
  const raw = new Map([
    ["apple", 10],
    ["pear", 5],
  ]);
  const prices = Maps.from(raw);
  raw.clear();
  const doubled = prices
    .set("banana", 20)
    .map((n) => n * 2)
    .filter((n) => n > 15);
  assert.deepEqual(doubled.toRecord(), { apple: 20, banana: 40 });
  assert.deepEqual(
    prices
      .modify("apple", (n) => n + 1)
      .filter((n) => n > 5)
      .values()
      .toArray(),
    [11],
  );
  const native = prices.toMap();
  native.clear();
  assert.equal(prices.size, 2);
  assert.equal(prices.set("apple", 10), prices);
  prices.forEach((_, __, view) => assert.equal(view, prices));
  const narrowed: ReadonlyMap<string, number> = Maps.make(["a", 1], ["b", "x"]).filter(
    (n) => typeof n === "number",
  );
  assert.equal(narrowed.get("a"), 1);
  assert.deepEqual(
    Maps.empty<string, number>()
      .set("x", 1)
      .mergeWith(new Map([["x", 2]]), (a, b) => a + b)
      .toArray(),
    [["x", 3]],
  );
  assert.ok(Equal.equals(prices, Maps.make(["pear", 5], ["apple", 10])));
  assert.ok(!Equal.equals(prices, doubled));
});

test("set chains keep stable order, guard callbacks and return mutable copies", () => {
  const raw = new Set(["read", "write"]);
  const permissions = Sets.from(raw);
  raw.clear();
  const next = permissions.add("admin").difference(Sets.make("write"));
  assert.deepEqual(next.toArray(), ["read", "admin"]);
  assert.ok(next.isSubset(permissions.union(new Set(["admin"]))));
  next.toSet().clear();
  assert.equal(next.size, 2);
  assert.equal(permissions.add("read"), permissions);
  assert.ok(Equal.equals(permissions, Sets.make("write", "read")));
  assert.ok(Equal.equals(Arr.make(permissions), Arr.make(Sets.make("read", "write"))));
  const result = Sets.make(1, "x", 2)
    .filter((n) => typeof n === "number")
    .flatMap((n) => [n, n + 1])
    .filterMap((n) => (n === 1 ? Result.err("skip") : Result.ok(n)));
  assert.deepEqual(result.toArray(), [2, 3]);
  assert.throws(
    () =>
      result.map(() => {
        throw Error("bad");
      }),
    isPanic,
  );
});

test("public constructor examples infer chain types", () => {
  const record = Maps.make(["apple", 10], ["pear", 5])
    .set("banana", 20)
    .map((price) => price * 2)
    .filter((price) => price > 15)
    .toRecord();
  assert.deepEqual(record, { apple: 20, banana: 40 });
  const prices = Maps.make(["apple", 10], ["pear", 5])
    .modify("apple", (n) => n + 1)
    .filter((price) => price > 5)
    .values()
    .toArray();
  assert.deepEqual(prices, [11]);
  assert.deepEqual(Sets.make("read", "write").add("admin").difference(Sets.make("write")).toArray(), [
    "read",
    "admin",
  ]);
});
