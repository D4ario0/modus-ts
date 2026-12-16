import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { test } from "node:test";
import { Rsa, Legacy, Hash } from "@modus.ts/crypto/Sync";
import * as Direct from "@modus.ts/crypto/Legacy";

test("RSA public components match across PKCS#1, SPKI and PKCS#8", () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pkcs8 = privateKey.export({ type: "pkcs8", format: "der" });
  const key = Rsa.fromPkcs8(pkcs8).getOrThrow();
  for (const parsed of [
    Rsa.fromPkcs1(privateKey.export({ type: "pkcs1", format: "der" })),
    Rsa.fromPkcs1(publicKey.export({ type: "pkcs1", format: "der" })),
    Rsa.fromSpki(publicKey.export({ type: "spki", format: "der" })),
  ]) assert.ok(Rsa.matches(key, parsed.getOrThrow()));
  assert.ok(!Rsa.matches(key, { ...key, exponent: Uint8Array.of(3) }));
  assert.equal(key.modulus.buffer.byteLength, key.modulus.length);
  assert.equal(key.exponent.buffer.byteLength, key.exponent.length);
  const ec = generateKeyPairSync("ec", { namedCurve: "P-256" });
  assert.ok(Rsa.fromSpki(ec.publicKey.export({ type: "spki", format: "der" })).isError());
  assert.ok(Rsa.fromPkcs8(ec.privateKey.export({ type: "pkcs8", format: "der" })).isError());
  assert.ok(Rsa.fromPkcs1(publicKey.export({ type: "pkcs1", format: "der" }), "private").isError());
  assert.ok(Rsa.fromPkcs8(pkcs8.subarray(1)).isError());
});

test("PKCS#12 derivation matches SHA-1 vectors and distinguishes null and empty passwords", () => {
  assert.equal(Direct, Legacy);
  const salt = Buffer.from("0a58cf64530d823f", "hex");
  const options = { salt, iterations: 1, purpose: "key", length: 24 } as const;
  const derive = (password: string | null) => Legacy.Kdf.pkcs12(Legacy.Hash.sha1, password, options).getOrThrow();
  assert.equal(derive("smeg").toHex(), "8aaae6297b6cb04642ab5b077851284eb7128f1a2a7fbca3");
  const iv = Legacy.Kdf.pkcs12(Legacy.Hash.sha1, "smeg", { ...options, purpose: "iv", length: 8 });
  assert.equal(iv.getOrThrow().toHex(), "79993dfe048d3b76");
  assert.notDeepEqual(derive(null), derive(""));
  assert.ok(Legacy.Kdf.pkcs12(Legacy.Hash.sha1, "", { ...options, iterations: 0 }).isError());
  assert.equal(salt.toString("hex"), "0a58cf64530d823f");
});

test("PKCS#12 SHA-256 handles Unicode and multiple digest blocks", () => {
  // OpenSSL PKCS12KDF with hexpass 007000e4007300730000 and id 3.
  const derived = Legacy.Kdf.pkcs12(Hash.sha256, "päss", {
    purpose: "mac", salt: Uint8Array.of(1, 2, 3, 4), length: 48, iterations: 5,
  });
  assert.equal(derived.getOrThrow().toHex(),
    "305bafa7e49cb9f5cfaf6c6d291c83793e70ca238c17f56bbd678408d94eaa71a38c8b34b0561a5c0b2b51734b3be182");
});
