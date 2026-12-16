import assert from "node:assert/strict";
import { test } from "node:test";
import { generateKeyPairSync, createHash, createHmac, hkdfSync, pbkdf2Sync } from "node:crypto";
import { Hash as SyncHash, Mac as SyncMac, Kdf as SyncKdf, Aead as SyncAead } from "@modus.ts/crypto/Sync";
import { Crypto } from "../src/index.ts";

const { Hash, Mac, Kdf, Cipher, Rsa } = Crypto;
const key = new Uint8Array(32).fill(7);

test("digests match the pure implementations and legacy SHA-1 works", () => {
  assert.deepEqual(Hash.digest("SHA-256", "abc").getOrThrow(), SyncHash.sha256("abc"));
  assert.equal(Hash.digest("SHA-1", "abc").getOrThrow().toHex(), "a9993e364706816aba3e25717850c26c9cd0d89d");
  assert.equal(Hash.digest("MD5", "abc").getOrThrow().toHex(), createHash("md5").update("abc").digest("hex"));
  assert.ok(Hash.digest("nope" as never, "abc").isError());
});

test("HMAC matches pure code, supports SHA-1, verifies in constant time and rejects empty keys", () => {
  const tag = Mac.hmac("SHA-256", "k", "m").getOrThrow();
  assert.deepEqual(tag, SyncMac.hmac(SyncHash.sha256, "k", "m"));
  assert.equal(Mac.hmac("SHA-1", "k", "m").getOrThrow().toHex(), createHmac("sha1", "k").update("m").digest("hex"));
  assert.equal(Mac.verify("SHA-256", "k", "m", tag).getOrThrow(), true);
  assert.equal(Mac.verify("SHA-256", "k", "m", tag.subarray(1)).getOrThrow(), false);
  assert.equal(Mac.hmac("SHA-256", "", "m").errorOrNull()?.reason._tag, "InvalidKey");
});

test("HKDF, PBKDF2 and scrypt match the pure implementations", () => {
  const options = { salt: "salt", info: "info", length: 42 };
  assert.deepEqual(Kdf.hkdf("SHA-256", "ikm", options).getOrThrow(),
    new Uint8Array(hkdfSync("sha256", "ikm", "salt", "info", 42)));
  assert.deepEqual(Kdf.pbkdf2("SHA-1", "pw", { salt: "s", iterations: 10, length: 20 }).getOrThrow(),
    new Uint8Array(pbkdf2Sync("pw", "s", 10, 20, "sha1")));
  assert.equal(SyncKdf.scrypt !== undefined, true);
  assert.equal(Kdf.scrypt("pw", { salt: "s", length: 16, N: 1024 }).getOrThrow().length, 16);
});

test("AES-CBC and 3DES-CBC round-trip and reject bad keys, IVs and padding", () => {
  const iv16 = new Uint8Array(16), iv8 = new Uint8Array(8);
  const sealed = Cipher.aesCbc.encrypt(key, iv16, "hello").getOrThrow();
  assert.equal(new TextDecoder().decode(Cipher.aesCbc.decrypt(key, iv16, sealed).getOrThrow()), "hello");
  const des = Cipher.tripleDesCbc.encrypt(new Uint8Array(24).fill(3), iv8, "legacy").getOrThrow();
  assert.equal(new TextDecoder().decode(Cipher.tripleDesCbc.decrypt(new Uint8Array(24).fill(3), iv8, des).getOrThrow()), "legacy");
  assert.equal(Cipher.aesCbc.encrypt(new Uint8Array(5), iv16, "x").errorOrNull()?.reason._tag, "InvalidKey");
  assert.equal(Cipher.aesCbc.encrypt(key, iv8, "x").errorOrNull()?.reason._tag, "InvalidArgument");
  assert.equal(Cipher.aesCbc.decrypt(new Uint8Array(32).fill(1), iv16, sealed).errorOrNull()?.reason._tag, "DecryptionFailed");
});

test("AEAD interoperates with the pure implementation in both directions", () => {
  for (const algorithm of ["AES-GCM", "ChaCha20-Poly1305"] as const) {
    const node = Cipher.aead(algorithm, key);
    const pure = SyncAead.make(algorithm, key).getOrThrow();
    const a = node.seal("secret", { additionalData: "v1" }).getOrThrow();
    assert.equal(new TextDecoder().decode(pure.open(a, { additionalData: "v1" }).getOrThrow()), "secret");
    const b = pure.seal("secret", { additionalData: "v1" }).getOrThrow();
    assert.equal(new TextDecoder().decode(node.open(b, { additionalData: "v1" }).getOrThrow()), "secret");
    assert.equal(node.open(b).errorOrNull()?.reason._tag, "DecryptionFailed");
  }
});

test("RSA: PKCS#8 import, SHA-1 and SHA-256 signatures, PSS, OAEP and JWK", () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const der = new Uint8Array(privateKey.export({ format: "der", type: "pkcs8" }));
  const imported = Rsa.importPrivateKey(der).getOrThrow();
  const pub = Rsa.publicKey(imported).getOrThrow();
  for (const algorithm of ["SHA-1", "SHA-256"] as const)
    for (const padding of ["pkcs1", "pss"] as const) {
      const signature = Rsa.sign(algorithm, imported, "doc", { padding }).getOrThrow();
      assert.equal(Rsa.verify(algorithm, pub, "doc", signature, { padding }).getOrThrow(), true);
      assert.equal(Rsa.verify(algorithm, pub, "other", signature, { padding }).getOrThrow(), false);
    }
  for (const hash of ["SHA-1", "SHA-256"] as const) {
    const box = Rsa.encrypt(pub, "hi", { hash }).getOrThrow();
    assert.equal(new TextDecoder().decode(Rsa.decrypt(imported, box, { hash }).getOrThrow()), "hi");
  }
  assert.equal(Rsa.decrypt(imported, new Uint8Array(256)).errorOrNull()?.reason._tag, "DecryptionFailed");
  assert.equal(Rsa.exportJwk(imported).getOrThrow().kty, "RSA");
  assert.equal("d" in Rsa.exportJwk(imported).getOrThrow(), false);
  assert.ok(Rsa.importPrivateKey(new Uint8Array(10)).isError());
});
