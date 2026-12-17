import { inspect } from "node:util";
import { expect, expectTypeOf, test } from "vite-plus/test";
import { Redacted, isPanic } from "modus.ts";
import * as Direct from "modus.ts/Redacted";

test("default output is REDACTED in string, template, JSON and inspect", () => {
  const secret = Redacted.make("hunter2");
  expect(Redacted.make).toBe(Direct.make);
  expect(String(secret)).toBe("REDACTED");
  expect(`${secret}`).toBe("REDACTED");
  expect(JSON.stringify({ secret })).toBe('{"secret":"REDACTED"}');
  expect(inspect({ secret })).not.toContain("hunter2");
  expect(inspect(secret)).toBe("REDACTED");
  expect(JSON.stringify({ ...secret })).not.toContain("hunter2");
  expect(Redacted.value(secret)).toBe("hunter2");
  expectTypeOf(Redacted.value(secret)).toEqualTypeOf<string>();
});

test("label and placeholder options", () => {
  expect(String(Redacted.make("x", { label: "api" }))).toBe("REDACTED:api");
  expect(String(Redacted.make("x", { placeholder: "***" }))).toBe("***");
  expect(String(Redacted.make("x", { label: "k", placeholder: "***" }))).toBe("***:k");
  expect(Redacted.make("x", { label: "api" }).label).toBe("api");
});

test("isRedacted narrows only wrapped values", () => {
  expect(Redacted.isRedacted(Redacted.make(1))).toBe(true);
  expect(Redacted.isRedacted("REDACTED")).toBe(false);
});

test("wipe drops the value, reports once and panics on later reads", () => {
  const secret = Redacted.make("s");
  expect(Redacted.isWiped(secret)).toBe(false);
  expect(Redacted.wipe(secret)).toBe(true);
  expect(Redacted.wipe(secret)).toBe(false);
  expect(Redacted.isWiped(secret)).toBe(true);
  try {
    Redacted.value(secret);
    expect.unreachable();
  } catch (e) {
    expect(isPanic(e)).toBe(true);
  }
});

test("wipe with zero overwrites typed arrays", () => {
  const bytes = new Uint8Array([1, 2, 3]);
  Redacted.wipe(Redacted.make(bytes), { zero: true });
  expect([...bytes]).toEqual([0, 0, 0]);
  const kept = new Uint8Array([1, 2, 3]);
  Redacted.wipe(Redacted.make(kept));
  expect([...kept]).toEqual([1, 2, 3]);
});

test("equals compares strings, bytes and custom values without revealing them", () => {
  expect(Redacted.equals(Redacted.make("a"), Redacted.make("a"))).toBe(true);
  expect(Redacted.equals(Redacted.make("a"), Redacted.make("b"))).toBe(false);
  expect(Redacted.equals(Redacted.make(new Uint8Array([1])), Redacted.make(new Uint8Array([1])))).toBe(true);
  expect(Redacted.equals(Redacted.make({ n: 1 }), Redacted.make({ n: 1 }), (x, y) => x.n === y.n)).toBe(true);
});
