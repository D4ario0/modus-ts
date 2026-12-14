import { test } from "node:test";
import assert from "node:assert/strict";
import * as z from "zod";
import * as v from "valibot";
import { Result, Schema, isPanic } from "../src/index.ts";

const Url = z.url({ protocol: /^https$/ });

test("zod: ok", () => {
  const r = Schema.parse(Url, "https://example.com");
  assert.ok(Result.isOk(r));
  assert.equal(r.value.toString(), "https://example.com");
});

test("zod: err carries tag and issues", () => {
  const r = Schema.parse(Url, "http://example.com");
  assert.ok(Result.isError(r));
  assert.equal(r.error._tag, "SchemaError");
  if (r.error._tag === "SchemaError") assert.ok(r.error.issues.length > 0);
});

test("valibot: ok and err", () => {
  const s = v.object({ n: v.number() });
  assert.ok(Result.isOk(Schema.parse(s, { n: 1 })));
  const bad = Schema.parse(s, { n: "x" });
  assert.ok(Result.isError(bad));
  if (Result.isError(bad)) assert.match(bad.error.message, /^n: /);
});

test("async schema: parse errs, parseAsync works", async () => {
  const s = z.string().refine(async (x) => x.length > 2);
  const sync = Schema.parse(s, "abcd");
  assert.ok(Result.isError(sync) && sync.error._tag === "AsyncSchemaError");
  assert.ok(Result.isOk(await Schema.parseAsync(s, "abcd")));
  assert.ok(Result.isError(await Schema.parseAsync(s, "a")));
});

test("works inside Result.gen", () => {
  const r = Result.gen(function* () {
    const a = yield* Schema.parse(z.number(), 1);
    const b = yield* Schema.parse(z.number(), "x");
    return Result.ok(a + b);
  });
  assert.ok(Result.isError(r));
});

test("a schema that throws or rejects is a defect: Panic, not Err", async () => {
  const throwing = { "~standard": { version: 1, vendor: "t", validate: () => { throw new Error("bug"); } } } as const;
  const rejecting = { "~standard": { version: 1, vendor: "t", validate: async () => { throw new Error("bug"); } } } as const;
  assert.throws(() => Schema.parse(throwing, 1), (e) => isPanic(e));
  await assert.rejects(Schema.parseAsync(throwing, 1), (e) => isPanic(e));
  await assert.rejects(Schema.parseAsync(rejecting, 1), (e) => isPanic(e));
});

test("sync parse of an async schema that later rejects does not leak an unhandled rejection", async () => {
  const rejecting = { "~standard": { version: 1, vendor: "t", validate: async () => { throw new Error("late"); } } } as const;
  let unhandled = false;
  const onUnhandled = () => { unhandled = true; };
  process.on("unhandledRejection", onUnhandled);
  const r = Schema.parse(rejecting, 1);
  assert.ok(Result.isError(r) && r.error._tag === "AsyncSchemaError");
  await new Promise((res) => setTimeout(res, 20));
  process.off("unhandledRejection", onUnhandled);
  assert.equal(unhandled, false);
});

test("Schema.StandardSchemaV1 is exported and infers output", () => {
  const validate = <S extends Schema.StandardSchemaV1>(s: S, v: unknown): Result<Schema.StandardSchemaV1.InferOutput<S>, unknown> =>
    Schema.parse(s, v);
  const r = validate(z.object({ n: z.number() }), { n: 1 });
  const n: number | undefined = Result.isOk(r) ? r.value.n : undefined;
  assert.equal(n, 1);
});
