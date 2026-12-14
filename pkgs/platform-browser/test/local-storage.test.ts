import assert from "node:assert/strict";
import { test } from "node:test";
import { isPanic, Json, Schema, type StandardSchemaV1 } from "modus.ts";
import { LocalStorage } from "@modus.ts/platform-browser";
import * as direct from "@modus.ts/platform-browser/LocalStorage";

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
  assert.equal(prefs.get("note").unwrap(), undefined);
  prefs.set("note", null).unwrap();
  assert.equal(storage.data.get("prefs:note"), "null");
  assert.equal(prefs.has("note").unwrap(), true);
  assert.equal(prefs.get("note").unwrap(), null);
  assert.equal(LocalStorage.make(schemas, { storage }).has("note").unwrap(), false);
  prefs.remove("note").unwrap();
  prefs.remove("note").unwrap();
  assert.equal(prefs.has("note").unwrap(), false);
  prefs.set("date", "2026-01-01").unwrap();
  const date: Date | undefined = prefs.get("date").unwrap();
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
    const required: number = prefs.get("zoom").unwrap();
  }
});

test("invalid writes preserve old data and corrupted entries remain removable", () => {
  const storage = memory();
  const prefs = LocalStorage.make(schemas, { storage });
  prefs.set("zoom", 2).unwrap();
  for (const value of [-1, NaN]) {
    const r = prefs.set("zoom", value);
    assert.ok(r.isErr() && r.error instanceof Schema.SchemaError);
  }
  assert.equal(prefs.get("zoom").unwrap(), 2);
  storage.data.set("zoom", "false");
  const wrong = prefs.get("zoom");
  assert.ok(wrong.isErr() && wrong.error instanceof Schema.SchemaError);
  storage.data.set("zoom", "{");
  const malformed = prefs.get("zoom");
  assert.ok(malformed.isErr() && malformed.error instanceof Json.JsonError);
  assert.equal(prefs.has("zoom").unwrap(), true);
  prefs.remove("zoom").unwrap();
});

test("serialization, asynchronous schemas and schema defects stay distinct", () => {
  const storage = memory();
  const store = LocalStorage.make({
    big: schema<bigint>(() => invalid),
    async: schema<number>(async () => ({ value: 1 })),
    broken: schema<number>(() => { throw Error("defect"); }),
  }, { storage });
  const big = store.set("big", 1n);
  assert.ok(big.isErr() && big.error instanceof Json.JsonError);
  const asyncResult = store.set("async", 1);
  assert.ok(asyncResult.isErr() && asyncResult.error instanceof Schema.AsyncSchemaError);
  assert.throws(() => store.set("broken", 1), isPanic);
  assert.equal(storage.data.size, 0);
});

test("browser storage is resolved lazily and access errors preserve context", () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const cause = new DOMException("blocked", "SecurityError");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw cause; } });
  try {
    const store = LocalStorage.make(schemas, { prefix: "ui:" });
    const r = store.get("zoom");
    assert.ok(r.isErr() && r.error instanceof LocalStorage.StorageError);
    assert.equal(r.error.key, "ui:zoom");
    assert.equal(r.error.operation, "get");
    assert.equal(r.error.cause, cause);
    assert.ok(store.has("zoom").isErr());
    assert.ok(store.remove("zoom").isErr());
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
  const quota = new DOMException("full", "QuotaExceededError");
  const store = LocalStorage.make(schemas, { storage: { ...memory(), setItem() { throw quota; } } });
  const r = store.set("zoom", 1);
  assert.ok(r.isErr() && r.error instanceof LocalStorage.StorageError);
  assert.equal(r.error.cause, quota);
});
