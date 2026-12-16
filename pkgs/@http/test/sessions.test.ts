import { assertError, unwrapError } from "modus.ts/testing";
import assert from "node:assert/strict";
import { test } from "node:test";
import * as z from "zod";
import * as v from "valibot";
import { isHttpError, type Cookies } from "@modus.ts/http";
import * as HttpSessions from "@modus.ts/http/HttpSessions";
import type { KeyValueStore } from "@modus.ts/persistence";

function fixture(incoming?: string) {
  const data = new Map<string, unknown>();
  class Store implements KeyValueStore {
    async get(key: string) { return data.get(key); }
    async set(key: string, value: unknown, ttl?: number) {
      assert.equal(ttl, 900);
      data.set(key, value);
    }
    async delete(key: string) { data.delete(key); }
  }
  const writes: Array<{ name: string; value: string; options: Cookies.CookieSetOptions }> = [];
  const cookies: Cookies.CookieJar = {
    get: () => incoming,
    set(name, value, options) { writes.push({ name, value, options }); },
    delete() { assert.fail("Deleting a field should preserve the cookie"); },
  };
  const store = new Store();
  const options = {
    store, cookies, config: { cookie: "sid", ttl: 900 },
    schemas: {
      "draft:id": v.object({ id: v.number() }),
      count: z.string().regex(/^\d+$/).transform(async value => Number(value)),
    },
  };
  return { session: HttpSessions.create(options).getOrThrow(), options, data, writes };
}

test("missing and malformed IDs never reach storage or start sessions on reads and deletes", async () => {
  for (const sid of [undefined, "", "bogus", crypto.randomUUID() + ":x", "../other"]) {
    const { session, options, writes } = fixture(sid);
    options.store.get = options.store.delete = async () => assert.fail("unexpected KV operation");
    assert.equal((await session.read("count")).getOrThrow(), null);
    (await session.delete("count")).getOrThrow();
    assert.equal(writes.length, 0);
  }
});

test("concurrent writes share an ID and independent entries with a read-only incoming cookie", async () => {
  const { session, data, writes, options } = fixture();
  if (false) {
    // @ts-expect-error Unknown field
    await session.read("unknown");
    // @ts-expect-error Write the schema input, not its transformed output
    await session.save("count", 42);
  }
  const results = await Promise.all([session.save("draft:id", { id: 1 }), session.save("count", "42")]);
  for (const result of results) result.getOrThrow();
  assert.equal(writes.length, 2);
  assert.deepEqual(writes[0], writes[1]);
  const { name, value, options: attributes } = writes[0];
  assert.equal(name, "sid");
  assert.ok(z.uuid().safeParse(value).success);
  assert.deepEqual(attributes, { path: "/", httpOnly: true, secure: true, sameSite: "lax", maxAge: 900 });
  assert.deepEqual(data.get("session:draft%3Aid:" + value), { id: 1 });
  assert.equal(data.get("session:count:" + value), "42");
  const count: number | null = (await session.read("count")).getOrThrow();
  assert.equal(count, 42);
  const next = HttpSessions.create({ ...options, cookies: { ...options.cookies, get: () => value } }).getOrThrow();
  (await next.delete("count")).getOrThrow();
  assert.equal((await next.read("count")).getOrThrow(), null);
  assert.deepEqual((await next.read("draft:id")).getOrThrow(), { id: 1 });
  assert.equal(writes.length, 2);
});

test("stale data reads as a miss and invalid writes fail before dispatch", async () => {
  const sid = crypto.randomUUID();
  const { session, data, writes } = fixture(sid);
  data.set("session:count:" + sid, "old");
  assert.equal((await session.read("count")).getOrThrow(), null);
  const result = await session.save("count", "bad");
  assert.equal(unwrapError(result)._tag, "SchemaError");
  assert.equal(data.get("session:count:" + sid), "old");
  assert.equal(writes.length, 0);
});

test("store and cookie errors preserve the cause and operation without logging the ID", async () => {
  const sid = crypto.randomUUID();
  const { session, options, writes } = fixture(sid);
  const cause = new Error("unavailable");
  options.store.get = options.store.set = options.store.delete = async () => { throw cause; };
  for (const operation of ["read", "save", "delete"] as const) {
    const result = await (operation === "save" ? session.save("count", "1") : session[operation]("count"));
    assert.ok(isHttpError(unwrapError(result)));
    assert.ok(result.error instanceof HttpSessions.SessionStoreError);
    assert.equal(result.error.operation, operation);
    assert.equal(result.error.cause, cause);
    assert.equal(result.error.message.includes(sid), false);
  }
  assert.equal(writes.length, 0);
  options.store.set = async () => {};
  options.cookies.set = () => { throw cause; };
  assertError(await session.save("count", "1"));
});

test("invalid configuration returns a SessionConfigError", () => {
  const { options } = fixture();
  for (const [config, field] of [
    [{ cookie: "sid", ttl: 0 }, "ttl"], [{ cookie: "sid", ttl: 1.5 }, "ttl"],
    [{ cookie: "sid", ttl: Number.NaN }, "ttl"], [{ cookie: "", ttl: 60 }, "cookie"],
  ] as const) {
    const result = HttpSessions.create({ ...options, config });
    assert.ok(!result.ok);
    assert.equal(result.error._tag, "HttpSessions.ConfigError");
    assert.equal(result.error.field, field);
  }
});
