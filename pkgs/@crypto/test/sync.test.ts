import { assertError, unwrapError } from "modus.ts/testing";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createCipheriv, createHash, createHmac, hkdfSync, pbkdf2Sync, scryptSync } from "node:crypto";
import { Result } from "modus.ts/Result";
import { isCryptoError, SecureRandom } from "@modus.ts/crypto";
import * as Sync from "@modus.ts/crypto/Sync";
import * as Web from "../src/Web.ts";
const key32 = new Uint8Array(32).map((_, i) => i);
const messages = ["", "abc", "café ☕", "x".repeat(1000)];

test("digests match node for every algorithm, one-shot and incremental", () => {
  for (const [hasher, name] of [
    [Sync.Hash.sha256, "sha256"], [Sync.Hash.sha384, "sha384"], [Sync.Hash.sha512, "sha512"],
    [Sync.Hash.sha3_256, "sha3-256"], [Sync.Hash.sha3_512, "sha3-512"],
    [Sync.Legacy.Hash.sha1, "sha1"], [Sync.Legacy.Hash.md5, "md5"],
  ] as const) {
    for (const message of messages) {
      const expected = createHash(name).update(message).digest("hex");
      assert.equal(hasher(message).toHex(), expected, name);
      const half = message.slice(0, message.length >> 1);
      const digest = Result.gen(function* () {
        const hash = hasher.create();
        yield* hash.update(half);
        yield* hash.update(message.slice(half.length));
        return hash.digest();
      });
      assert.equal(digest.getOrThrow().toHex(), expected);
    }
  }
  assert.equal(Sync.Hash.sha256.outputLen, 32);
  assert.equal(Sync.Hash.sha512.blockLen, 128);
  assert.equal(Sync.Hash.blake3("").toHex(), "af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262");
  assert.equal(Sync.Legacy.Hash.ripemd160("abc").toHex(), "8eb208f7e05d987a9b044a8e98c6b087f15a0bfc");
  assert.equal(Sync.Hash.blake2b("abc").toHex().slice(0, 16), "ba80a53f981c4d0d");
});

test("bytes and text hash the same way, and views hash only their visible range", () => {
  const bytes = new TextEncoder().encode("abc");
  assert.deepEqual(Sync.Hash.sha256(bytes), Sync.Hash.sha256("abc"));
  const padded = new Uint8Array([9, 9, ...bytes, 9]);
  assert.deepEqual(Sync.Hash.sha256(padded.subarray(2, 5)), Sync.Hash.sha256("abc"));
});

test("HMAC matches node and rejects forged or truncated tags", () => {
  for (const [hasher, name] of [[Sync.Hash.sha256, "sha256"], [Sync.Hash.sha512, "sha512"], [Sync.Legacy.Hash.sha1, "sha1"]] as const) {
    for (const key of [new Uint8Array(0), key32, new Uint8Array(300).fill(7)]) {
      const tag = Sync.Mac.hmac(hasher, key, "message");
      assert.equal(tag.toHex(), createHmac(name, key).update("message").digest("hex"), name);
      assert.ok(Sync.Mac.verify(hasher, key, "message", tag));
    }
  }
  const tag = Sync.Mac.hmac(Sync.Hash.sha256, key32, "message");
  assert.ok(!Sync.Mac.verify(Sync.Hash.sha256, key32, "messagE", tag));
  assert.ok(!Sync.Mac.verify(Sync.Hash.sha256, key32, "message", tag.subarray(0, 31)));
  assert.ok(!Sync.Mac.verify(Sync.Hash.sha256, key32, "message", new Uint8Array(32)));
});

test("HKDF, PBKDF2 and scrypt match node, including SHA-1 variants", () => {
  const salt = new Uint8Array([1, 2, 3, 4]);
  assert.equal(
    Sync.Kdf.hkdf(Sync.Hash.sha256, key32, { salt, info: "ctx", length: 42 }).getOrThrow().toHex(),
    Buffer.from(hkdfSync("sha256", key32, salt, "ctx", 42)).toString("hex"),
  );
  assert.equal(Sync.Kdf.hkdf(Sync.Hash.sha256, key32).getOrThrow().toHex(),
    Buffer.from(hkdfSync("sha256", key32, new Uint8Array(0), new Uint8Array(0), 32)).toString("hex"));
  for (const [hasher, name] of [[Sync.Hash.sha256, "sha256"], [Sync.Legacy.Hash.sha1, "sha1"]] as const) {
    assert.equal(
      Sync.Kdf.pbkdf2(hasher, "pässword", { salt, iterations: 1000, length: 20 }).getOrThrow().toHex(),
      pbkdf2Sync("pässword", salt, 1000, 20, name).toString("hex"),
    );
  }
  assert.equal(
    Sync.Kdf.scrypt("pw", { salt, N: 1024 }).getOrThrow().toHex(),
    scryptSync("pw", salt, 32, { N: 1024, r: 8, p: 1 }).toString("hex"),
  );
});

test("AEAD round-trips every algorithm and rejects tampering", () => {
  for (const algorithm of ["AES-GCM", "ChaCha20-Poly1305", "XChaCha20-Poly1305"] as const) {
    const box = Sync.Aead.make(algorithm, key32).getOrThrow();
    const options = { additionalData: "v1" };
    const sealed = box.seal("café", options).getOrThrow();
    assert.equal(sealed.iv.length, algorithm === "XChaCha20-Poly1305" ? 24 : 12);
    assert.equal(sealed.ciphertext.length, new TextEncoder().encode("café").length + 16);
    assert.notDeepEqual(box.seal("café", options).getOrThrow().iv, sealed.iv);
    assert.equal(new TextDecoder().decode(box.open(sealed, options).getOrThrow()), "café");

    const failures = [
      box.open(sealed),
      box.open(sealed, { additionalData: "v2" }),
      box.open({ ...sealed, ciphertext: sealed.ciphertext.map((b, i) => (i === 0 ? b ^ 1 : b)) }, options),
      box.open({ ...sealed, iv: sealed.iv.map(b => b ^ 1) }, options),
      box.open({ ...sealed, ciphertext: new Uint8Array(3) }, options),
      Sync.Aead.make(algorithm, new Uint8Array(32).fill(1)).getOrThrow().open(sealed, options),
    ];
    for (const result of failures) {
      const error = unwrapError(result);
      assert.ok(isCryptoError(error));
      assert.equal(error.reason._tag, "DecryptionFailed");
    }
    const short = box.open({ ...sealed, iv: sealed.iv.subarray(1) }, options);
    assert.equal(unwrapError(short).reason._tag, "InvalidArgument");
    assert.equal(box.open(box.seal(new Uint8Array(0)).getOrThrow()).getOrThrow().length, 0);
  }
});

test("ChaCha20-Poly1305 matches the RFC 8439 vector", () => {
  const key = Uint8Array.from(Buffer.from("808182838485868788898a8b8c8d8e8f909192939495969798999a9b9c9d9e9f", "hex"));
  const nonce = Uint8Array.from(Buffer.from("070000004041424344454647", "hex"));
  const aad = Uint8Array.from(Buffer.from("50515253c0c1c2c3c4c5c6c7", "hex"));
  const plaintext = "Ladies and Gentlemen of the class of '99: If I could offer you only one tip for the future, sunscreen would be it.";
  const sealed = Sync.Aead.make("ChaCha20-Poly1305", key).getOrThrow().seal(plaintext, { additionalData: aad, nonce }).getOrThrow();
  assert.equal(sealed.ciphertext.subarray(-16).toHex(), "1ae10b594f09e26a7e902ecbd0600691");
  assert.equal(sealed.ciphertext.subarray(0, 16).toHex(), "d31a8d34648e60db7b86afbc53ef7ec2");
});

test("AES-GCM from either tier opens on the other", async () => {
  const raw = key32;
  const sync = Sync.Aead.make("AES-GCM", raw).getOrThrow();
  const webKey = (await Web.Aead.key(raw)).getOrThrow();
  const options = { additionalData: "tenant" };
  const fromSync = sync.seal("hello", options).getOrThrow();
  assert.equal(new TextDecoder().decode((await Web.Aead.decrypt(fromSync, webKey, options)).getOrThrow()), "hello");
  const fromWeb = (await Web.Aead.encrypt("world", webKey, options)).getOrThrow();
  assert.equal(new TextDecoder().decode(sync.open(fromWeb, options).getOrThrow()), "world");
});

test("both tiers agree on digests, HMAC, HKDF and PBKDF2", async () => {
  const salt = new Uint8Array([9, 8, 7]);
  for (const message of messages) {
    assert.deepEqual((await Web.Hash.digest(message)).getOrThrow(), Sync.Hash.sha256(message));
    assert.deepEqual((await Web.Hash.digest(message, "SHA-512")).getOrThrow(), Sync.Hash.sha512(message));
  }
  const macKey = (await Web.Mac.key(key32)).getOrThrow();
  assert.deepEqual((await Web.Mac.sign("m", macKey)).getOrThrow(), Sync.Mac.hmac(Sync.Hash.sha256, key32, "m"));
  assert.deepEqual(
    (await Web.Kdf.hkdf(key32, { salt, info: "i" })).getOrThrow(),
    Sync.Kdf.hkdf(Sync.Hash.sha256, key32, { salt, info: "i" }).getOrThrow(),
  );
  assert.deepEqual(
    (await Web.Kdf.pbkdf2("pw", { salt, iterations: 500 })).getOrThrow(),
    Sync.Kdf.pbkdf2(Sync.Hash.sha256, "pw", { salt, iterations: 500 }).getOrThrow(),
  );
});

test("legacy AES-CBC matches node, pads, and reports bad ciphertext as a value", () => {
  const key = key32.subarray(0, 16);
  const iv = new Uint8Array(16).fill(5);
  const cbc = Sync.Legacy.Cipher.aesCbc(key, iv).getOrThrow();
  for (const message of ["", "a", "sixteen bytes!!!", "café ☕ and more than one block of text"]) {
    const cipher = Sync.Legacy.Cipher.aesCbc(key, iv).getOrThrow();
    const encrypted = cipher.encrypt(message).getOrThrow();
    assert.equal(cipher.encrypt(message).errorOrNull()?.reason._tag, "InvalidArgument");
    const reference = createCipheriv("aes-128-cbc", key, iv);
    assert.equal(encrypted.toHex(), Buffer.concat([reference.update(message), reference.final()]).toString("hex"));
    assert.equal(new TextDecoder().decode(cbc.decrypt(encrypted).getOrThrow()), message);
  }
  assertError(cbc.decrypt(new Uint8Array(5)));
  assertError(cbc.decrypt(new Uint8Array(32)));
});

test("randomness is synchronous and shared", () => {
  assert.equal(SecureRandom.randomBytes(16).getOrThrow().length, 16);
});

test("invalid sync parameters and finalized hashes return typed failures", () => {
  const salt = new Uint8Array(8);
  const hash = Sync.Hash.sha256.create();
  assert.ok(hash.digest().ok);
  const invalid = [
    [Sync.Kdf.hkdf(Sync.Hash.sha256, key32, { length: 255 * 32 + 1 }), "Kdf.hkdf", "InvalidArgument"],
    [Sync.Kdf.pbkdf2(Sync.Hash.sha256, "pw", { salt, iterations: 0 }), "Kdf.pbkdf2", "InvalidArgument"],
    [Sync.Kdf.scrypt("pw", { salt, N: 1000 }), "Kdf.scrypt", "InvalidArgument"],
    [Sync.Aead.make("AES-GCM", new Uint8Array(15)), "Aead.make", "InvalidKey"],
    [Sync.Aead.make("ChaCha20-Poly1305", new Uint8Array(16)), "Aead.make", "InvalidKey"],
    [Sync.Aead.make("AES-GCM", key32).flatMap(box => box.seal("x", { nonce: salt })), "Aead.seal", "InvalidArgument"],
    [Sync.Legacy.Cipher.aesCbc(salt, new Uint8Array(16)), "Legacy.Cipher.aesCbc", "InvalidKey"],
    [Sync.Legacy.Cipher.aesCbc(key32, salt), "Legacy.Cipher.aesCbc", "InvalidArgument"],
    [hash.update("more"), "Hash.update", "InvalidArgument"],
    [hash.digest(), "Hash.digest", "InvalidArgument"],
  ] as const;
  for (const [result, operation, reason] of invalid) {
    assert.ok(!result.ok && isCryptoError(result.error));
    assert.equal(result.error.operation, "Sync." + operation);
    assert.equal(result.error.reason._tag, reason);
  }
});
