import assert from "node:assert/strict";
import { test } from "node:test";
import { pbkdf2Sync, createCipheriv } from "node:crypto";
import {
  Aead, Cipher, CryptoError, isCryptoError, Kdf, KeyAgreement, KeyFormat,
  KeyWrap, Password, Signature, WebCrypto, Mac, Digest, Result,
} from "modus-ts";
import * as group from "modus-ts/crypto";
import type { Reason } from "modus-ts/crypto/CryptoError";

function failure<T>(result: Result<T, CryptoError>, reason: Reason) {
  assert.ok(result.isErr());
  assert.ok(isCryptoError(result.error));
  assert.equal(result.error.reason._tag, reason);
}

const hex = (s: string) => Uint8Array.fromHex(s);
const text = (v: Uint8Array) => new TextDecoder().decode(v);

test("root, grouped and individual crypto exports agree", async () => {
  for (const [name, module] of Object.entries({ Aead, Cipher, CryptoError, Kdf, KeyAgreement,
    KeyFormat, KeyWrap, Password, Signature, WebCrypto })) {
    assert.equal(group[name as keyof typeof group], module);
    const direct = await import("modus-ts/crypto/" + name);
    assert.equal(name === "CryptoError" ? direct.CryptoError : direct, module);
  }
  assert.equal(WebCrypto.get().unwrap(), crypto);
  failure(WebCrypto.get({} as Crypto), "ProviderUnavailable");
  failure(await Aead.generateKey({ provider: {} as Crypto }), "ProviderUnavailable");
  failure(await Digest.digest("", "MD5" as Digest.Algorithm), "UnsupportedAlgorithm");
});

test("AES-GCM authenticates ciphertext, IV and additional data", async () => {
  const key = (await Aead.generateKey()).unwrap();
  assert.equal(key.extractable, false);
  const options = { additionalData: "tenant" };
  const sealed = (await Aead.encrypt("café", key, options)).unwrap();
  assert.equal(sealed.iv.length, 12);
  assert.notDeepEqual((await Aead.encrypt("café", key, options)).unwrap().iv, sealed.iv);
  assert.equal(text((await Aead.decrypt(sealed, key, options)).unwrap()), "café");
  failure(await Aead.decrypt(sealed, key), "DecryptionFailed");
  failure(await Aead.decrypt(sealed, (await Aead.generateKey()).unwrap(), options), "DecryptionFailed");
  for (const bytes of [sealed.iv, sealed.ciphertext]) {
    bytes[0] ^= 1;
    failure(await Aead.decrypt(sealed, key, options), "DecryptionFailed");
    bytes[0] ^= 1;
  }
  failure(await Aead.decrypt({ ...sealed, iv: new Uint8Array(8) }, key), "InvalidArgument");
  failure(await KeyFormat.encode(key, "raw"), "InvalidKey");
  failure(await Aead.key(new Uint8Array(15)), "InvalidKey");
});

test("AES-GCM known answer for zero key, IV and empty message", async () => {
  const key = (await Aead.key(new Uint8Array(16))).unwrap();
  const sealed = { iv: new Uint8Array(12), ciphertext: hex("58e2fccefa7e3061367f1d57a4e7455a") };
  assert.equal((await Aead.decrypt(sealed, key)).unwrap().length, 0);
});

test("RFC 5869 A.1 HKDF and PBKDF2 cross-check", async () => {
  const salt = hex("000102030405060708090a0b0c");
  const bytes = await Kdf.hkdf(new Uint8Array(22).fill(11), {
    salt, info: hex("f0f1f2f3f4f5f6f7f8f9"), length: 42,
  });
  assert.equal(bytes.unwrap().toHex(),
    "3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865");
  const out = await Kdf.pbkdf2("mañana", { salt, hash: "SHA-512", iterations: 1000, length: 40 });
  assert.equal(out.unwrap().toHex(), pbkdf2Sync("mañana", salt, 1000, 40, "sha512").toString("hex"));
  failure(await Kdf.pbkdf2("x", { salt, iterations: 0 }), "InvalidArgument");
  failure(await Kdf.hkdf(salt, { salt, info: "", length: 0.5 }), "InvalidArgument");
});

test("salted password records distinguish invalid records and mismatches", async () => {
  const record = (await Password.hash("mañana")).unwrap();
  assert.notEqual(record, (await Password.hash("mañana")).unwrap());
  assert.equal((await Password.verify("mañana", record)).unwrap(), true);
  assert.equal((await Password.verify("wrong", record)).unwrap(), false);
  for (const invalid of ["", record.slice(1), record.replace("600000", "9999999"), record + "x"]) {
    failure(await Password.verify("x", invalid), "InvalidPasswordHash");
  }
  failure(await Password.hash("\ud800"), "InvalidArgument");
  failure(await Password.hash("x", { iterations: 1 }), "InvalidArgument");
});

for (const algorithm of ["Ed25519", "ECDSA", "RSA-PSS", "RSASSA-PKCS1-v1_5"] as const) {
  test(algorithm + " signs, verifies and rejects tampered input", async () => {
    const pair = (await Signature.generateKey(algorithm)).unwrap();
    assert.equal(pair.privateKey.extractable, false);
    const signature = (await Signature.sign("hello", pair.privateKey)).unwrap();
    assert.equal((await Signature.verify("hello", signature, pair.publicKey)).unwrap(), true);
    assert.equal((await Signature.verify("other", signature, pair.publicKey)).unwrap(), false);
    failure(await Signature.sign("hello", pair.publicKey), "InvalidKey");
  });
}

test("RSASSA-PKCS1-v1_5 works with imported SHA-1 and SHA-256 keys", async () => {
  const pair = (await Signature.generateKey("RSASSA-PKCS1-v1_5", { extractable: true })).unwrap();
  assert.equal((pair.privateKey.algorithm as RsaHashedKeyAlgorithm).hash.name, "SHA-256");
  const pkcs8 = (await KeyFormat.encode(pair.privateKey, "pkcs8")).unwrap();
  const jwk = (await KeyFormat.encode(pair.publicKey, "jwk")).unwrap();
  for (const hash of ["SHA-1", "SHA-256"]) {
    const algorithm = { name: "RSASSA-PKCS1-v1_5", hash };
    const privateKey = (await KeyFormat.decode(pkcs8, "pkcs8", { algorithm, usages: ["sign"] })).unwrap();
    // Only the modulus and exponent, as a signer read from a certificate would have them.
    const publicKey = (await KeyFormat.decode({ kty: "RSA", n: jwk.n, e: jwk.e }, "jwk",
      { algorithm, usages: ["verify"] })).unwrap();
    const signature = (await Signature.sign("<SignedInfo/>", privateKey)).unwrap();
    assert.equal(signature.length, 384);
    assert.deepEqual((await Signature.sign("<SignedInfo/>", privateKey)).unwrap(), signature, "deterministic");
    assert.equal((await Signature.verify("<SignedInfo/>", signature, publicKey)).unwrap(), true);
    assert.equal((await Signature.verify("<SignedInfo />", signature, publicKey)).unwrap(), false);
  }
  const pssSha1 = (await KeyFormat.decode(pkcs8, "pkcs8", {
    algorithm: { name: "RSA-PSS", hash: "SHA-1" }, usages: ["sign"] })).unwrap();
  failure(await Signature.sign("x", pssSha1), "InvalidKey");
});

test("PEM, JWK and binary asymmetric key round trips", async () => {
  const pair = (await Signature.generateKey("Ed25519", { extractable: true })).unwrap();
  for (const key of [pair.privateKey, pair.publicKey]) {
    const binary = key.type === "private" ? "pkcs8" : "spki";
    for (const format of [binary, "jwk", "pem"] as const) {
      const encoded = (await KeyFormat.encode(key, format)).unwrap();
      const restored = (await KeyFormat.decode(encoded, format, {
        algorithm: "Ed25519", usages: key.usages, extractable: true,
      })).unwrap();
      assert.deepEqual((await KeyFormat.encode(restored, binary)).unwrap(),
        (await KeyFormat.encode(key, binary)).unwrap());
    }
  }
  failure(await KeyFormat.decode("bad", "pem", { algorithm: "Ed25519", usages: ["verify"] }), "InvalidKey");
  failure(await Signature.sign("", (await Mac.generateKey()).unwrap()), "InvalidKey");
});

for (const algorithm of ["X25519", "ECDH"] as const) {
  test(algorithm + " produces the same shared secret for both peers", async () => {
    const alice = (await KeyAgreement.generateKey(algorithm)).unwrap();
    const bob = (await KeyAgreement.generateKey(algorithm)).unwrap();
    const secret = (await KeyAgreement.derive(alice.privateKey, bob.publicKey)).unwrap();
    assert.equal(secret.length, 32);
    assert.deepEqual(secret, (await KeyAgreement.derive(bob.privateKey, alice.publicKey)).unwrap());
    failure(await KeyAgreement.derive(alice.publicKey, bob.privateKey), "InvalidKey");
  });
}

test("RFC 3394 section 4.1 AES key wrap", async () => {
  const wrapping = (await KeyFormat.decode(hex("000102030405060708090a0b0c0d0e0f"), "raw",
    { algorithm: "AES-KW", usages: ["wrapKey", "unwrapKey"] })).unwrap();
  const raw = hex("00112233445566778899aabbccddeeff");
  const key = (await Aead.key(raw, { extractable: true })).unwrap();
  const wrapped = (await KeyWrap.wrap(key, wrapping)).unwrap();
  assert.equal(wrapped.toHex(), "1fa68b0a8112b447aef34bd8fb5a7b829d3e862371d2cfe5");
  const options = { algorithm: "AES-GCM", usages: ["decrypt"] } as const;
  const restored = (await KeyWrap.unwrap(wrapped, wrapping, options)).unwrap();
  assert.equal(restored.extractable, false);
  const sealed = (await Aead.encrypt("hello", key)).unwrap();
  assert.equal(text((await Aead.decrypt(sealed, restored)).unwrap()), "hello");
  wrapped[0] ^= 1;
  failure(await KeyWrap.unwrap(wrapped, wrapping, options), "UnwrapFailed");
});

test("RSA-OAEP wraps a secret key", async () => {
  const pair = (await KeyWrap.generateKeyPair()).unwrap();
  const key = (await Aead.generateKey({ extractable: true })).unwrap();
  const wrapped = (await KeyWrap.wrap(key, pair.publicKey)).unwrap();
  const restored = (await KeyWrap.unwrap(wrapped, pair.privateKey, {
    algorithm: "AES-GCM", usages: ["decrypt"],
  })).unwrap();
  const sealed = (await Aead.encrypt("message", key)).unwrap();
  assert.equal(text((await Aead.decrypt(sealed, restored)).unwrap()), "message");
});

for (const algorithm of ["AES-CBC", "AES-CTR"] as const) {
  test(algorithm + " matches node:crypto", async () => {
    const key = (await Cipher.generateKey(algorithm, { extractable: true })).unwrap();
    const raw = (await KeyFormat.encode(key, "raw")).unwrap();
    const iv = crypto.getRandomValues(new Uint8Array(16));
    const cipher = createCipheriv(algorithm === "AES-CBC" ? "aes-256-cbc" : "aes-256-ctr", raw, iv);
    const bytes = (await Cipher.encrypt("hello", key, { iv })).unwrap();
    assert.equal(bytes.toHex(), Buffer.concat([cipher.update("hello"), cipher.final()]).toString("hex"));
    assert.equal(text((await Cipher.decrypt(bytes, key, { iv })).unwrap()), "hello");
    failure(await Cipher.encrypt("hello", key, { iv: iv.slice(1) }), "InvalidArgument");
  });
}
