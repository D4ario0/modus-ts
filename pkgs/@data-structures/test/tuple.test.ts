import assert from "node:assert/strict";
import { test } from "node:test";
import { Tuple } from "@modus.ts/data-structures";
import { isPanic } from "modus.ts";
import * as direct from "@modus.ts/data-structures/Tuple";

test("tuple positions and literal types survive selection and concatenation", () => {
  const row = Object.freeze(direct.make("a", 1, true));
  const first: "a" = Tuple.get(row, 0);
  const picked: [true, "a", true] = Tuple.pick(row, [2, 0, 2]);
  const omitted: [1] = Tuple.omit(row, [2, 0]);
  assert.deepEqual(picked, [true, first, true]);
  assert.deepEqual(Tuple.appendElements(omitted, [false]), [1, false]);
  assert.deepEqual(Tuple.appendElement(row, null), ["a", 1, true, null]);
  const swapped: readonly [true, 1, "a"] = Tuple.renameIndices(row, ["2", undefined, "0"]);
  assert.deepEqual(swapped, [true, 1, "a"]);
  const values: readonly number[] = [1, 2];
  assert.ok(Tuple.isTupleOf(values, 2));
  const pair: readonly [number, number] = values;
  assert.ok(Tuple.isTupleOfAtLeast(pair, 1));
});

test("transformations preserve untouched types and guard callbacks", () => {
  const row = Tuple.make("x", 2, true);
  const changed: [number, 2, string] = Tuple.evolve(row, [s => s.length, undefined, b => String(b)]);
  const selected: ["x", number, true] = Tuple.mapPick(row, [1], n => n + 1);
  const remaining: [string, 2, string] = Tuple.mapOmit(row, [1], String);
  assert.deepEqual(changed, [1, 2, "true"]);
  assert.deepEqual(selected, ["x", 3, true]);
  assert.deepEqual(remaining, ["x", 2, "true"]);
  assert.deepEqual(Tuple.map(row, String), ["x", "2", "true"]);
  assert.throws(() => Tuple.map(row, () => { throw Error(); }), isPanic);
});

test("element-wise comparison and reduction", () => {
  const order = Tuple.makeOrder([(a: number, b: number) => a - b, (a: string, b: string) => a.localeCompare(b)]);
  assert.ok(order([1, "z"], [2, "a"]) < 0);
  assert.ok(Tuple.makeEquivalence([Object.is, Object.is])([1, "a"], [1, "a"]));
  const reducer = Tuple.makeReducer([
    { initialValue: 0, combine: (a: number, b: number) => a + b },
    { initialValue: "", combine: (a: string, b: string) => a + b },
  ]);
  assert.deepEqual(reducer.combine(reducer.initialValue, [2, "a"]), [2, "a"]);
});
