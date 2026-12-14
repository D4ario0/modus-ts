import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { test } from "node:test";
import { Digest, Mac, SecureRandom, Hex } from "modus-ts";
import * as group from "modus-ts/crypto";
import * as digest from "modus-ts/crypto/Digest";
import * as mac from "modus-ts/crypto/Mac";
import * as secure from "modus-ts/crypto/SecureRandom";
import { uniformInt } from "../src/internal/uniformInt.ts";

test("public exports and SHA-256 known answers", async () => {
  assert.equal(Digest, digest);
  assert.equal(group.Digest, digest);
  assert.equal(group.Mac, mac);
  assert.equal(group.SecureRandom, secure);
  assert.equal(group.CryptoError, Mac.CryptoError);
  assert.equal(Mac, mac);
  assert.equal(SecureRandom, secure);
  assert.equal((await Digest.sha256("abc")).map(Hex.encode).unwrap(),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal((await Digest.digest("")).unwrap().toHex(),
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
});

const algorithms = [
  ["SHA-256", "sha256"], ["SHA-384", "sha384"], ["SHA-512", "sha512"],
] as const;

test("digest accepts UTF-8, byte views and shared buffers without hashing adjacent bytes", async () => {
  const text = "mañana 🌞";
  const bytes = new TextEncoder().encode(text);
  for (const backing of [new ArrayBuffer(64), new SharedArrayBuffer(64)]) {
    const view = new Uint8Array(backing, 3, bytes.length);
    view.set(bytes);
    for (const [algorithm, name] of algorithms) {
      const expected = createHash(name).update(text).digest("hex");
      assert.equal((await Digest[name](text)).unwrap().toHex(), expected);
      assert.equal((await Digest.digest(view, algorithm)).unwrap().toHex(), expected);
    }
  }
});

test("RFC 4231 test case 1 and cross-checks for each HMAC algorithm", async () => {
  const secret = new Uint8Array(20).fill(0x0b);
  for (const [algorithm, name] of algorithms) {
    const key = (await Mac.key(secret, algorithm)).unwrap();
    assert.equal(key.extractable, false);
    const tag = (await Mac.sign("Hi There", key)).unwrap();
    if (name === "sha256") assert.equal(tag.toHex(),
      "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7");
    assert.equal(tag.toHex(), createHmac(name, secret).update("Hi There").digest("hex"));
    assert.ok((await Mac.verify("Hi There", tag, key)).unwrap());
    assert.equal((await Mac.verify("hi there", tag, key)).unwrap(), false);
    assert.equal((await Mac.verify("Hi There", tag.subarray(1), key)).unwrap(), false);
    tag[0] ^= 1;
    assert.equal((await Mac.verify("Hi There", tag, key)).unwrap(), false);
  }
});

test("generated keys, mismatched keys and provider errors", async () => {
  const key = (await Mac.generateKey()).unwrap();
  assert.equal(key.extractable, false);
  const message = new Uint8Array([0, 255, 42]);
  const tag = (await Mac.sign(message, key)).unwrap();
  assert.ok((await Mac.verify(message, tag, key)).unwrap());
  const other = (await Mac.generateKey()).unwrap();
  assert.equal((await Mac.verify(message, tag, other)).unwrap(), false);
  const wrong = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const rejected = await Mac.sign(message, wrong);
  assert.ok(rejected.isErr() && rejected.error instanceof Mac.CryptoError);
  assert.ok((await Mac.key(new Uint8Array())).isErr());
  assert.ok((await Digest.digest("", "SHA-1" as Digest.Algorithm)).isErr());
  assert.ok((await Mac.generateKey("SHA-1" as Mac.Algorithm)).isErr());
});

test("sample large byte arrays and both interval conventions", () => {
  assert.equal(secure.randomBytes(0).unwrap().length, 0);
  assert.equal(secure.randomBytes(65537).unwrap().length, 65537);
  for (const n of [-1, 1.5, Infinity, NaN]) assert.ok(secure.randomBytes(n).isErr());
  assert.equal(secure.intBetween(2, 2).unwrap(), 2);
  assert.equal(secure.intBetween(2, 3, { halfOpen: true }).unwrap(), 2);
  assert.ok(secure.intBetween(2, 2, { halfOpen: true }).isErr());
  assert.ok(secure.intBetween(2, 1).isErr());
  assert.ok(secure.intBetween(1.5, 3).isErr());
  assert.ok(secure.intBetween(0, 2 ** 53).isErr());
  const sample = secure.intBetween(Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER).unwrap();
  assert.ok(Number.isSafeInteger(sample));
  const draws = [0xffffffff, 5];
  assert.equal(uniformInt(() => draws.shift()!, 1, 6), 6);
  assert.equal(draws.length, 0);
  const items = Object.freeze([3, 1, 1, 2]);
  assert.deepEqual(secure.shuffle(items.values()).unwrap().sort(), [1, 1, 2, 3]);
  assert.deepEqual(secure.shuffle([]).unwrap(), []);
});

test("UUID and ULID layouts, same-millisecond ordering and clock rollback", t => {
  assert.match(secure.uuidV4().unwrap(), /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  const time = 1700000000123;
  let now = time;
  t.mock.method(Date, "now", () => now);
  const uuid = secure.uuidV7().unwrap();
  const ulid = secure.ulid().unwrap();
  assert.match(uuid, /^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  assert.equal(parseInt(uuid.slice(0, 13).replace("-", ""), 16), time);
  assert.match(ulid, /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  assert.equal([...ulid.slice(0, 10)].reduce((n, c) => n * 32 + alphabet.indexOf(c), 0), time);
  const second = secure.uuidV7().unwrap(), next = secure.ulid().unwrap();
  assert.ok(second > uuid && next > ulid);
  now--;
  assert.ok(secure.uuidV7().unwrap() > second && secure.ulid().unwrap() > next);
});

test("unavailable crypto returns typed failures without a pseudo-random fallback", async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "crypto")!;
  try {
    Object.defineProperty(globalThis, "crypto", { configurable: true, value: undefined });
    const result = await Digest.sha256("test");
    assert.ok(result.isErr() && result.error instanceof Digest.CryptoError);
    assert.ok((await Mac.generateKey()).isErr());
    assert.ok(secure.randomBytes(4).isErr());
    assert.ok(secure.intBetween(0, 10).isErr());
    assert.ok(secure.shuffle([1, 2]).isErr());
    assert.ok(secure.uuidV4().isErr());
  } finally {
    Object.defineProperty(globalThis, "crypto", original);
  }
});

test("SHA-1 is available only through Digest.sha1", async () => {
  assert.equal((await Digest.sha1("abc")).unwrap().toHex(), "a9993e364706816aba3e25717850c26c9cd0d89d");
  assert.equal((await Digest.sha1("")).unwrap().toHex(), "da39a3ee5e6b4b0d3255bfef95601890afd80709");
  assert.equal((await Digest.sha1("abc")).unwrap().toBase64(), "qZk+NkcGgWq6PiVxeFDCbJzQ2J0=");
  const view = new Uint8Array([0, 97, 98, 99, 0]).subarray(1, 4);
  assert.deepEqual((await Digest.sha1(view)).unwrap(), (await Digest.sha1("abc")).unwrap());
});

test("algorithm constants", async () => {
  const { Digest, Mac, Signature, KeyAgreement, Cipher } = await import("modus-ts/crypto");
  assert.deepEqual([Digest.Algorithm.SHA256, Mac.Algorithm.SHA512], ["SHA-256", "SHA-512"]);
  assert.deepEqual([Signature.Algorithm.RsaPss, KeyAgreement.Algorithm.X25519, Cipher.Algorithm.AesCbc],
    ["RSA-PSS", "X25519", "AES-CBC"]);
  assert.ok((await Digest.digest("abc", Digest.Algorithm.SHA384)).isOk());
});
