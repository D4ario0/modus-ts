import { makeIdentity } from "../src/Pki/internalIdentity.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Pkcs12 as portable } from "@modus.ts/pki";
import { Rsa } from "@modus.ts/node/Crypto";
import { Pkcs12, X509 } from "@modus.ts/node/Pki";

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
