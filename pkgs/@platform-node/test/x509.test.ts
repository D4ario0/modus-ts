import { assertError } from "modus.ts/testing";
import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pki } from "../src/index.ts";

const openssl = (cwd: string, ...args: string[]) => execFileSync("openssl", args, { cwd, stdio: "pipe" });

test("X.509: fields, issuer check and signature verification", { skip: !tryOpenssl() }, () => {
  const dir = mkdtempSync(join(tmpdir(), "x509-"));
  try {
    openssl(dir, "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "ca.key", "-out", "ca.pem",
      "-days", "30", "-subj", "/CN=Test CA");
    openssl(dir, "req", "-newkey", "rsa:2048", "-nodes", "-keyout", "leaf.key", "-out", "leaf.csr", "-subj", "/CN=leaf");
    openssl(dir, "x509", "-req", "-in", "leaf.csr", "-CA", "ca.pem", "-CAkey", "ca.key", "-CAcreateserial",
      "-out", "leaf.pem", "-days", "10");
    const ca = Pki.X509.parse(readFileSync(join(dir, "ca.pem"), "utf8")).getOrThrow();
    const leaf = Pki.X509.parse(readFileSync(join(dir, "leaf.pem"), "utf8")).getOrThrow();
    const info = Pki.X509.info(leaf).getOrThrow();
    assert.match(info.subject, /CN=leaf/);
    assert.match(info.issuer, /CN=Test CA/);
    assert.ok(info.validTo > info.validFrom);
    assert.equal(info.publicKey.kty, "RSA");
    assert.equal(Pki.X509.checkIssued(leaf, ca).getOrThrow(), true);
    assert.equal(Pki.X509.verifiedBy(leaf, ca).getOrThrow(), true);
    assert.equal(Pki.X509.verifiedBy(leaf, leaf).getOrThrow(), false);
    assertError(Pki.X509.parse("garbage"));
    writeFileSync(join(dir, "ok"), "");
  } finally { rmSync(dir, { recursive: true }); }
});

function tryOpenssl() { try { execFileSync("openssl", ["version"], { stdio: "pipe" }); return true; } catch { return false; } }
