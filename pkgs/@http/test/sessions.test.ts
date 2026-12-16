// Deferred test cases for the HttpSessions prototype.
// import { assertError, unwrapError } from "modus.ts/testing";
// import assert from "node:assert/strict";
// import { test } from "node:test";
// import * as z from "zod";
// import * as v from "valibot";
// import { HttpSessions, isHttpError, Cookies } from "@modus.ts/http";
// import { create } from "@modus.ts/http/HttpSessions";
//
// function fixture(incoming?: string) {
//   const data = new Map<string, unknown>();
//   const writes: Array<{ name: string; value: string; options: Cookies.CookieSetOptions }> = [];
//   const cookies: Cookies.CookieJar = {
//     get: () => incoming,
//     set(name, value, options) { writes.push({ name, value, options }); },
//     delete() { assert.fail("Deleting a field should preserve the cookie"); },
//   };
//   const kv: HttpSessions.Store = {
//     async get(key) { return data.get(key) ?? null; },
//     async set(key, value, options) {
//       assert.equal(options.expirationTtl, 900);
//       data.set(key, value);
//     },
//     async delete(key) { data.delete(key); },
//   };
//   const options = {
//     kv, cookies, config: { cookie: "sid", ttl: 900 },
//     schemas: {
//       "draft:id": v.object({ id: v.number() }),
//       count: z.string().regex(/^\d+$/).transform(async value => Number(value)),
//     },
//   };
//   return { session: create(options), options, data, writes };
// }
//
// test("missing and malformed IDs never reach storage or start sessions on reads and deletes", async () => {
//   for (const sid of [undefined, "", "bogus", crypto.randomUUID() + ":x", "../other"]) {
//     const { session, options, writes } = fixture(sid);
//     options.kv.get = options.kv.delete = async () => assert.fail("unexpected KV operation");
//     assert.equal((await session.read("count")).unwrap(), null);
//     (await session.delete("count")).unwrap();
//     assert.equal(writes.length, 0);
//   }
// });
//
// test("concurrent writes share an ID and independent entries with a read-only incoming cookie", async () => {
//   const { session, data, writes, options } = fixture();
//   if (false) {
//     // @ts-expect-error Unknown field
//     await session.read("unknown");
//     // @ts-expect-error Write the schema input, not its transformed output
//     await session.save("count", 42);
//   }
//   const results = await Promise.all([session.save("draft:id", { id: 1 }), session.save("count", "42")]);
//   for (const result of results) result.unwrap();
//   assert.equal(writes.length, 2);
//   assert.deepEqual(writes[0], writes[1]);
//   const { name, value, options: attributes } = writes[0];
//   assert.equal(name, "sid");
//   assert.ok(z.uuid().safeParse(value).success);
//   assert.deepEqual(attributes, { path: "/", httpOnly: true, secure: true, sameSite: "lax", maxAge: 900 });
//   assert.deepEqual(data.get("session:draft%3Aid:" + value), { id: 1 });
//   assert.equal(data.get("session:count:" + value), "42");
//   const count: number | null = (await session.read("count")).unwrap();
//   assert.equal(count, 42);
//   const next = HttpSessions.create({ ...options, cookies: { ...options.cookies, get: () => value } });
//   (await next.delete("count")).unwrap();
//   assert.equal((await next.read("count")).unwrap(), null);
//   assert.deepEqual((await next.read("draft:id")).unwrap(), { id: 1 });
//   assert.equal(writes.length, 2);
// });
//
// test("stale data reads as a miss and invalid writes fail before dispatch", async () => {
//   const sid = crypto.randomUUID();
//   const { session, data, writes } = fixture(sid);
//   data.set("session:count:" + sid, "old");
//   assert.equal((await session.read("count")).unwrap(), null);
//   const result = await session.save("count", "bad");
//   assert.equal(unwrapError(result)._tag, "SchemaError");
//   assert.equal(data.get("session:count:" + sid), "old");
//   assert.equal(writes.length, 0);
// });
//
// test("store and cookie errors preserve the cause and operation without logging the ID", async () => {
//   const sid = crypto.randomUUID();
//   const { session, options, writes } = fixture(sid);
//   const cause = new Error("unavailable");
//   options.kv.get = options.kv.set = options.kv.delete = async () => { throw cause; };
//   for (const operation of ["read", "save", "delete"] as const) {
//     const result = await (operation === "save" ? session.save("count", "1") : session[operation]("count"));
//     assert.ok(isHttpError(unwrapError(result)));
//     assert.ok(result.error instanceof HttpSessions.SessionStoreError);
//     assert.equal(result.error.operation, operation);
//     assert.equal(result.error.cause, cause);
//     assert.equal(result.error.message.includes(sid), false);
//   }
//   assert.equal(writes.length, 0);
//   options.kv.set = async () => {};
//   options.cookies.set = () => { throw cause; };
//   assertError(await session.save("count", "1"));
// });
