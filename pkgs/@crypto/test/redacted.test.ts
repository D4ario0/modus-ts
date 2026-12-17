import assert from "node:assert/strict";
import { test } from "node:test";
import { Redacted } from "modus.ts";
import * as Sync from "@modus.ts/crypto/Sync";
import * as Web from "../src/Web.ts";

const salt = new Uint8Array(16).fill(7);

test("Sync.Kdf accepts a Redacted password", () => {
  const plain = Sync.Kdf.pbkdf2(Sync.Hash.sha256, "pw", { salt, iterations: 1000 }).getOrThrow();
  assert.deepEqual(Sync.Kdf.pbkdf2(Sync.Hash.sha256, Redacted.make("pw"), { salt, iterations: 1000 }).getOrThrow(), plain);
  const scrypt = Sync.Kdf.scrypt("pw", { salt, N: 1024 }).getOrThrow();
  assert.deepEqual(Sync.Kdf.scrypt(Redacted.make("pw"), { salt, N: 1024 }).getOrThrow(), scrypt);
});

test("Web.Kdf.pbkdf2 accepts a Redacted password", async () => {
  const plain = (await Web.Kdf.pbkdf2("pw", { salt, iterations: 1000 })).getOrThrow();
  const wrapped = (await Web.Kdf.pbkdf2(Redacted.make("pw"), { salt, iterations: 1000 })).getOrThrow();
  assert.deepEqual(wrapped, plain);
  const bytes = (await Web.Kdf.pbkdf2(Redacted.make(new TextEncoder().encode("pw")), { salt, iterations: 1000 })).getOrThrow();
  assert.deepEqual(bytes, plain);
});

test("Password.hash and verify accept a Redacted password", async () => {
  const record = (await Web.Password.hash(Redacted.make("hunter2"))).getOrThrow();
  assert.equal((await Web.Password.verify("hunter2", record)).getOrThrow(), true);
  assert.equal((await Web.Password.verify(Redacted.make("hunter2"), record)).getOrThrow(), true);
  assert.equal((await Web.Password.verify(Redacted.make("nope"), record)).getOrThrow(), false);
});
