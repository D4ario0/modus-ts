import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { Bool, isPanic } from "@modus.ts/core";
import * as direct from "@modus.ts/core/Bool";

test("Boolean guards, coercion and ordering", () => {
  assert.equal(Bool.isBoolean, direct.isBoolean);
  assert.equal(Bool.Boolean, globalThis.Boolean);
  for (const value of [0, "", new Boolean(false), null, undefined]) assert.ok(!Bool.isBoolean(value));
  assert.deepEqual([true, false, true, false].sort(Bool.Order), [false, false, true, true]);
});

test("truth tables in direct and right-curried form", () => {
  const pairs = [[false, false], [false, true], [true, false], [true, true]] as const;
  for (const [key, answers] of [
    ["and", "0001"], ["or", "0111"], ["xor", "0110"], ["eqv", "1001"],
    ["nor", "1000"], ["nand", "1110"], ["implies", "1101"],
  ] as const) {
    pairs.forEach(([a, b], i) => {
      assert.equal(Bool[key](a, b), answers[i] === "1");
      assert.equal(Bool[key](b)(a), answers[i] === "1");
      assert.equal(Bool.Equivalence(a, b), a === b);
      assert.equal(Bool.not(a), !a);
      assert.ok(Bool.isBoolean(a));
    });
  }
});

test("match is lazy and wraps callback defects", () => {
  const branches = { onTrue: () => 1, onFalse: () => { throw new Error("unexpected"); } };
  assert.equal(Bool.match(true, branches), 1);
  assert.equal(Bool.match(branches)(true), 1);
  assert.throws(() => Bool.match(false, branches), isPanic);
  assert.equal(Bool.match(false, { onTrue: () => 1, onFalse: () => "off" }), "off");
});

test("predicates stop early while reducers consume all values", () => {
  let visits = 0;
  function* values(first: boolean) {
    yield first;
    visits++;
    yield !first;
  }
  assert.ok(Bool.every([]) && !Bool.some([]));
  assert.ok(!Bool.every(values(false)) && Bool.some(values(true)));
  assert.equal(visits, 0);
  assert.ok(Bool.ReducerAnd.combineAll([]) && !Bool.ReducerOr.combineAll([]));
  assert.ok(!Bool.ReducerAnd.combineAll(values(false)) && Bool.ReducerOr.combineAll(values(true)));
  assert.equal(visits, 2);
});
