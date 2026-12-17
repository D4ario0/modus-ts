import { Redacted } from "modus.ts";
import { makeIdentity } from "../src/Pki/internalIdentity.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Pkcs12 as portable } from "@modus.ts/pki";
import { Rsa } from "@modus.ts/node/Crypto";
import { Pkcs12, X509 } from "@modus.ts/node/Pki";
import { Crypto } from "@modus.ts/node";

const fixture = (name: string) =>
  readFileSync(new URL(`../../@pki/test/fixtures/${name}.p12`, import.meta.url));

test("Node PFX returns the same keys, certificates and attributes as Sync", () => {
  for (const name of ["aes128-sha1", "aes256-sha256", "signer/aes256", "legacy-rc2-3des", "signer/legacy"]) {
    const file = fixture(name);
    const password = "secret";
    assert.deepEqual(Pkcs12.parse(file, password).getOrThrow(), portable.parse(file, password).getOrThrow());
  }
});

test("native 3DES decrypts the signing key and certificate after MAC verification", () => {
  const file = fixture("3des-sha1");
  const { keys, certificates } = Pkcs12.parse(file, "secret").getOrThrow();
  const key = Rsa.importPrivateKey(keys[0].value).getOrThrow();
  const cert = X509.parse(certificates[0].value).getOrThrow();
  assert.ok(cert.checkPrivateKey(key));
  assert.equal(Pkcs12.parse(file, "wrong").errorOrNull()?.reason._tag, "IntegrityFailed");
  assert.ok(Pkcs12.identity(fixture("signer/legacy"), "secret", 1_800_000_000).ok);
});

test("identity selects the same signer with and without native single-key parsing", () => {
  const now = 1_800_000_000;
  const single = { trustedSingleKey: true };
  const fallback = makeIdentity(Pkcs12.parse, undefined);
  for (const name of ["signer/aes256", "3des-sha1"]) {
    const bytes = fixture(name);
    const password = "secret";
    const expected = Pkcs12.identity(bytes, password, now).getOrThrow();
    assert.deepEqual(fallback(bytes, password, now, single).getOrThrow(), expected);
    assert.deepEqual(Pkcs12.identity(bytes, password, now, single).getOrThrow(), expected);
    assert.equal(Pkcs12.identity(bytes, "wrong", now, single).errorOrNull()?.reason._tag, "IntegrityFailed");
    assert.equal(Pkcs12.identity(bytes, password, expected.notAfter + 1, single)
      .errorOrNull()?.reason._tag, "InvalidCertificate");
  }
});

test("native dispatch requires opt-in and a bounded envelope, never retries on failure", () => {
  const bytes = fixture("signer/aes256");
  const single = { trustedSingleKey: true };
  let fullCalls = 0, nativeCalls = 0;
  const identity = makeIdentity((file, password) => {
    fullCalls++;
    return Pkcs12.parse(file, password);
  }, () => {
    nativeCalls++;
    throw Object.assign(new Error("MAC failure"), { code: "ERR_OSSL_PKCS12_MAC_VERIFY_FAILURE" });
  });
  const now = 1_800_000_000;
  assert.ok(identity(bytes, "secret", now).ok);
  assert.equal(identity(fixture("signer/excessive-iterations"), "secret", now, single).errorOrNull()?.reason._tag, "InvalidArgument");
  assert.equal(identity(bytes.subarray(1), "secret", now, single).errorOrNull()?.reason._tag, "InvalidArgument");
  assert.equal(nativeCalls, 0);
  assert.equal(identity(bytes, "secret", now, single).errorOrNull()?.reason._tag, "IntegrityFailed");
  assert.equal(nativeCalls, 1);
  assert.equal(fullCalls, 1);
});

test("node Pkcs12 and Kdf accept a Redacted password on every path", () => {
  const now = 1_800_000_000;
  const bytes = fixture("signer/aes256");
  const expected = Pkcs12.identity(bytes, "secret", now).getOrThrow();
  assert.deepEqual(Pkcs12.identity(bytes, Redacted.make("secret"), now).getOrThrow(), expected);
  assert.deepEqual(Pkcs12.identity(bytes, Redacted.make("secret"), now, { trustedSingleKey: true }).getOrThrow(), expected);
  assert.deepEqual(Pkcs12.parse(bytes, Redacted.make("secret")).getOrThrow(), Pkcs12.parse(bytes, "secret").getOrThrow());
  const salt = new Uint8Array(16).fill(3);
  const options = { salt, iterations: 1000, length: 32 };
  assert.deepEqual(Crypto.Kdf.pbkdf2("SHA-256", Redacted.make("pw"), options).getOrThrow(), Crypto.Kdf.pbkdf2("SHA-256", "pw", options).getOrThrow());
  assert.deepEqual(Crypto.Kdf.scrypt(Redacted.make("pw"), { salt, length: 32, N: 1024 }).getOrThrow(), Crypto.Kdf.scrypt("pw", { salt, length: 32, N: 1024 }).getOrThrow());
});
