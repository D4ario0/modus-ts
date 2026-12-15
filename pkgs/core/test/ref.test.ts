import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { Ref as root, isPanic } from "@modus.ts/core";
import * as Ref from "@modus.ts/core/Ref";

test("ref notifies on change only, using structural equality", () => {
  assert.equal(Ref, root);
  const cell = Ref.make({ n: 1 });
  const seen: number[] = [];
  const stop = cell.subscribe(v => seen.push(v.n));
  cell.set({ n: 1 });
  cell.update(v => ({ n: v.n + 1 }));
  stop();
  cell.set({ n: 3 });
  assert.deepEqual(seen, [1, 2]);
  assert.deepEqual(cell.get(), { n: 3 });
});

test("listeners see the latest value, even when set re-enters", () => {
  const cell = Ref.make(0);
  const seen: number[] = [];
  cell.subscribe(v => { if (v === 1) cell.set(2); });
  cell.subscribe(v => seen.push(v));
  cell.set(1);
  assert.deepEqual(seen, [0, 2, 2]);
});

test("a throwing listener becomes a Panic after the others run", () => {
  const cell = Ref.make(0);
  const seen: number[] = [];
  cell.subscribe(v => { if (v === 1) throw new Error("boom"); });
  cell.subscribe(v => seen.push(v));
  assert.throws(() => cell.set(1), e => isPanic(e));
  assert.deepEqual(seen, [0, 1]);
  assert.equal(cell.get(), 1);
  assert.throws(() => cell.update(() => { throw new Error("bad"); }), e => isPanic(e));
});

test("map keeps a stable reference and notifies only on derived changes", () => {
  const user = Ref.make({ name: "Ada", visits: 1 });
  const name = Ref.map(user, u => u.name);
  const info = Ref.map(user, u => ({ ...u }));
  const first = info.get();
  assert.equal(info.get(), first);
  const seen: string[] = [];
  name.subscribe(n => seen.push(n));
  user.set({ name: "Ada", visits: 2 });
  user.set({ name: "Bo", visits: 2 });
  assert.deepEqual(seen, ["Ada", "Bo"]);
  assert.equal(name.get(), "Bo");
  assert.notEqual(info.get(), first);
});

test("subscriptions are independent and failed initial callbacks are removed", () => {
  const cell = Ref.make(0);
  const seen: number[] = [];
  const listen = (n: number) => seen.push(n);
  const stop = cell.subscribe(listen);
  const other = cell.subscribe(listen);
  stop();
  stop();
  assert.throws(() => cell.subscribe(() => { throw Error("initial"); }), isPanic);
  cell.set(1);
  other();
  cell.set(2);
  assert.deepEqual(seen, [0, 0, 1]);
});

test("unsubscribing during notification skips the removed listener", () => {
  const cell = Ref.make(false);
  let stop: () => void;
  const seen: boolean[] = [];
  cell.subscribe(active => { if (active) stop(); });
  stop = cell.subscribe(active => seen.push(active));
  cell.set(true);
  assert.deepEqual(seen, [false]);
});

test("derived views respect custom equality and stable NaN values", () => {
  const cell = Ref.make(0, { equals: Object.is });
  const signs = Ref.map(cell, Math.sign, { equals: Object.is });
  const missing = Ref.map(cell, () => NaN);
  const seen: number[] = [];
  const absent: number[] = [];
  signs.subscribe(n => seen.push(n));
  missing.subscribe(n => absent.push(n));
  cell.set(-0);
  cell.set(1);
  cell.set(2);
  assert.deepEqual(seen, [0, -0, 1]);
  assert.deepEqual(absent, [NaN]);
});

test("custom equality defects become panics before assigning the new value", () => {
  const equals = () => { throw Error("broken"); };
  const cell = Ref.make(1, {equals});
  assert.throws(() => cell.set(2), isPanic);
  assert.equal(cell.get(), 1);
  const source = Ref.make(1);
  const mapped = Ref.map(source, x => x, {equals});
  source.set(2);
  assert.throws(() => mapped.get(), isPanic);
});
