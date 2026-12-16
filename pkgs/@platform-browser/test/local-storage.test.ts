import assert from "node:assert/strict";
import { test } from "node:test";
import * as Schema from "modus.ts/Schema";
import type { StandardSchemaV1 } from "modus.ts/Schema";
import * as Json from "@modus.ts/encoding/Json";
import { LocalStorage } from "../src/index.ts";
import * as direct from "../src/LocalStorage.ts";

function schema<I, O = I>(validate: StandardSchemaV1<I, O>["~standard"]["validate"]): StandardSchemaV1<I, O> {
  return { "~standard": { version: 1, vendor: "test", validate } };
}

const invalid = { issues: [{ message: "invalid" }] };
const schemas = {
  zoom: schema<number>(value => typeof value === "number" && value > 0 ? { value } : invalid),
  date: schema<string, Date>(s => typeof s === "string" ? { value: new Date(s) } : invalid),
  note: schema<string | null>(value => value === null || typeof value === "string" ? { value } : invalid),
};

function memory() {
  const data = new Map<string, string>();
  return {
    data,
    getItem(key: string) { return data.get(key) ?? null; },
    setItem(key: string, value: string) { data.set(key, value); },
    removeItem(key: string) { data.delete(key); },
  };
}

test("storage binds key types, preserves null and isolates prefixes", () => {
  assert.equal(direct, LocalStorage);
  const storage = memory();
  const prefs = LocalStorage.make(schemas, { storage, prefix: "prefs:" });
  assert.equal(prefs.get("note").getOrThrow(), undefined);
  prefs.set("note", null).getOrThrow();
  assert.equal(storage.data.get("prefs:note"), "null");
  assert.equal(prefs.has("note").getOrThrow(), true);
  assert.equal(prefs.get("note").getOrThrow(), null);
  assert.equal(LocalStorage.make(schemas, { storage }).has("note").getOrThrow(), false);
  prefs.remove("note").getOrThrow();
  prefs.remove("note").getOrThrow();
  assert.equal(prefs.has("note").getOrThrow(), false);
  prefs.set("date", "2026-01-01").getOrThrow();
  const date: Date | undefined = prefs.get("date").getOrThrow();
  assert.deepEqual(date, new Date("2026-01-01"));
  assert.equal(storage.data.get("prefs:date"), '"2026-01-01"');
  if (false) {
    // @ts-expect-error Only declared keys are accepted.
    prefs.get("missing");
    // @ts-expect-error Each key requires its own input type.
    prefs.set("zoom", "2");
    // @ts-expect-error Transforms take the input type on write.
    prefs.set("date", new Date());
    // @ts-expect-error A read can miss.
    const required: number = prefs.get("zoom").getOrThrow();
  }
});

test("invalid writes preserve old data and corrupted entries remain removable", () => {
  const storage = memory();
  const prefs = LocalStorage.make(schemas, { storage });
  prefs.set("zoom", 2).getOrThrow();
  for (const value of [-1, NaN]) {
    const r = prefs.set("zoom", value);
    assert.ok(r.isError() && r.error instanceof Schema.SchemaError);
  }
  assert.equal(prefs.get("zoom").getOrThrow(), 2);
  storage.data.set("zoom", "false");
  const wrong = prefs.get("zoom");
  assert.ok(wrong.isError() && wrong.error instanceof Schema.SchemaError);
  storage.data.set("zoom", "{");
  const malformed = prefs.get("zoom");
  assert.ok(malformed.isError() && malformed.error instanceof Json.JsonError);
  assert.equal(prefs.has("zoom").getOrThrow(), true);
  prefs.remove("zoom").getOrThrow();
});

test("serialization, asynchronous schemas and validator defects stay distinct", () => {
  const storage = memory();
  const store = LocalStorage.make({
    big: schema<bigint>(() => invalid),
    async: schema<number>(async () => ({ value: 1 })),
    broken: schema<number>(() => { throw Error("defect"); }),
  }, { storage });
  const big = store.set("big", 1n);
  assert.ok(big.isError() && big.error instanceof Json.JsonError);
  const asyncResult = store.set("async", 1);
  assert.ok(asyncResult.isError() && asyncResult.error instanceof Schema.AsyncSchemaError);
  const broken = store.set("broken", 1);
  assert.ok(broken.isError() && broken.error instanceof Schema.ValidatorError);
  assert.equal(storage.data.size, 0);
});

test("browser storage is resolved lazily and access errors preserve context", () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const cause = new DOMException("blocked", "SecurityError");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw cause; } });
  try {
    const store = LocalStorage.make(schemas, { prefix: "ui:" });
    const r = store.get("zoom");
    assert.ok(r.isError() && r.error instanceof LocalStorage.StorageError);
    assert.equal(r.error.key, "ui:zoom");
    assert.equal(r.error.operation, "get");
    assert.equal(r.error.cause, cause);
    assert.ok(store.has("zoom").isError());
    assert.ok(store.remove("zoom").isError());
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
  const quota = new DOMException("full", "QuotaExceededError");
  const store = LocalStorage.make(schemas, { storage: { ...memory(), setItem() { throw quota; } } });
  const r = store.set("zoom", 1);
  assert.ok(r.isError() && r.error instanceof LocalStorage.StorageError);
  assert.equal(r.error.cause, quota);
});
