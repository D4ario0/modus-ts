import assert from "node:assert/strict";
import { test } from "node:test";
import { Arr, AsyncIter, Iter, Num, Str, isPanic } from "modus.ts";
import * as direct from "modus.ts/array";

const fail = (): never => { throw Error("callback"); };

test("length checks narrow readonly arrays", () => {
  assert.equal(direct.only, Arr.only);
  const xs: readonly number[] = [1, 2];
  assert.ok(Arr.isNonEmpty(xs));
  assert.ok(Arr.hasAtLeast(xs, 2));
  const pair: readonly [number, number, ...number[]] = xs;
  assert.equal(Arr.only(pair), undefined);
  assert.equal(Arr.only([]), undefined);
  assert.equal(Arr.only([0]), 0);
  assert.equal(Arr.hasAtLeast([], 1), false);
  assert.throws(() => Arr.hasAtLeast(xs, -1), RangeError);
});

test("partitions and groups retain union variants", () => {
  type A = { kind: "a"; x: number };
  type B = { kind: "b"; y: string };
  const rows: readonly (A | B)[] = [{ kind: "a", x: 2 }, { kind: "b", y: "!" }];
  const [a, b]: [A[], B[]] = Arr.partition(rows, row => row.kind === "a");
  assert.deepEqual([a, b], [[rows[0]], [rows[1]]]);
  const groups = Arr.groupByProp(rows, "kind");
  const first: A | undefined = groups.a?.[0];
  assert.equal(first, rows[0]);
  if (groups.b) {
    const values: [B, ...B[]] = groups.b;
    assert.deepEqual(values, b);
  }
  assert.deepEqual(Arr.groupByProp(rows.slice(0, 1), "kind"), { a });
});

test("keyed operations handle collisions, symbols and inherited names", () => {
  const s = Symbol();
  const keys = [s, "__proto__", "constructor", s];
  assert.deepEqual(Arr.countBy(keys, x => x), { [s]: 2, ["__proto__"]: 1, constructor: 1 });
  assert.deepEqual(Arr.indexBy([1, 2], () => "__proto__"), { ["__proto__"]: 2 });
  assert.deepEqual(Arr.uniqueBy([1, -1, 2, NaN, NaN], Math.abs), [1, 2, NaN]);
  assert.throws(() => Arr.partition(keys, fail), isPanic);
});

test("sorting and single-pass selection use stable precedence", () => {
  const rows = Object.freeze([{ a: 2, b: 1 }, { a: 1, b: 1 }, { a: 1, b: 2 }, { a: 1, b: 2 }]);
  assert.deepEqual(Arr.sortBy(rows, r => r.a, [r => r.b, "desc"]), [rows[2], rows[3], rows[1], rows[0]]);
  assert.equal(Arr.firstBy(rows, r => r.a, [r => r.b, "desc"]), rows[2]);
  assert.equal(Arr.firstBy([], () => 0), undefined);
  assert.throws(() => Arr.sortBy(rows, fail), isPanic);
});

test("batching, splitting and pairing retain boundaries", () => {
  assert.deepEqual(Arr.chunk([1, 2, 3], 2), [[1, 2], [3]]);
  assert.throws(() => Arr.chunk([], 0), RangeError);
  assert.deepEqual(Arr.splitWhen([1, 2], x => x === 2), [[1], [2]]);
  assert.deepEqual(Arr.splitWhen([1], () => false), [[1], []]);
  assert.deepEqual(Arr.zip([1, 2], ["a"]), [[1, "a"]]);
  assert.deepEqual(Arr.zipWith([1], [2, 3], (a, b) => a + b), [3]);
});

test("plain stream helpers pull lazily and close both inputs", async () => {
  let closed = 0;
  function* source() {
    try { yield 1; yield 1; yield 2; } finally { closed++; }
  }
  const pairs = Iter.zipWith(source(), source(), (a, b) => a + b);
  assert.equal(pairs.next().value, 2);
  pairs.return(undefined);
  assert.equal(closed, 2);
  assert.deepEqual([...Iter.chunkValues(Iter.uniqueBy(source(), x => x), 2)], [[1, 2]]);
  const unique = AsyncIter.uniqueBy(source(), async x => x);
  assert.deepEqual(await AsyncIter.collect(AsyncIter.zipWith(unique, "ab", async (x, y) => x + y)), ["1a", "2b"]);
  await assert.rejects(AsyncIter.zipWith(source(), source(), async () => fail()).next(), isPanic);
  assert.equal(closed, 6);
});

test("checked aggregates handle extremes and invalid inputs", () => {
  assert.equal(Num.averageBy([{ n: 1 }, { n: 3 }], x => x.n).unwrap(), 2);
  assert.throws(() => Num.averageBy([1], fail), isPanic);
  assert.ok(Num.averageBy([], Number).isErr());
  assert.equal(Num.median(Object.freeze([3, 1, 2])).unwrap(), 2);
  assert.equal(Num.median([1, 2]).unwrap(), 1.5);
  assert.equal(Num.median([Number.MAX_VALUE, Number.MAX_VALUE]).unwrap(), Number.MAX_VALUE);
  assert.ok(Num.median([]).isErr());
  assert.ok(Num.median([Infinity]).isErr());
});

test("truncation includes the suffix", () => {
  assert.equal(Str.truncate("a😀bc", 3), "a…");
  assert.equal(Str.truncate("abcdef", 4, "..."), "a...");
  assert.equal(Str.truncate("abc", 0), "");
  assert.equal(Str.truncate("abc", 3), "abc");
});

test("filterMap and partitionMap transform once and preserve each group's order", () => {
  const rows = ["42", "invalid", "0", "abc"] as const;
  const values: number[] = direct.filterMap(rows, Num.parseInteger);
  assert.deepEqual(values, [42, 0]);
  const seen: number[] = [];
  const groups: [number[], number[]] = Arr.partitionMap(rows, (text, index) => {
    seen.push(index);
    return Num.parseInteger(text).mapError(() => index + 1);
  });
  assert.deepEqual(seen, [0, 1, 2, 3]);
  assert.deepEqual(groups, [[42, 0], [2, 4]]);
  assert.deepEqual(Arr.partitionMap([], Num.parseInteger), [[], []]);
  assert.deepEqual(Arr.filterMap(["bad"], Num.parseInteger), []);
  assert.throws(() => Arr.filterMap(rows, fail), isPanic);
  assert.throws(() => Arr.partitionMap(rows, fail), isPanic);
});

test("traverse preserves order and stops at the first error", () => {
  assert.equal(direct.traverse, Arr.traverse);
  assert.deepEqual(Arr.traverse([], Num.parseInteger).unwrap(), []);
  assert.deepEqual(Arr.traverse(["4", "0"] as const, Num.parseInteger).unwrap(), [4, 0]);
  const seen: number[] = [];
  const result = Arr.traverse(["3", "invalid", "ignored"], (text, index) => {
    seen.push(index);
    return Num.parseInteger(text);
  });
  assert.deepEqual(seen, [0, 1]);
  assert.ok(result.isErr() && result.error.input === "invalid");
  assert.throws(() => Arr.traverse([1], fail), isPanic);
});
