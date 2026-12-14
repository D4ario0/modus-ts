import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { Console, Digest, Mac, Logger as SharedLogger, Utf8 } from "modus-ts";
import * as Platform from "modus-ts/platform";
import { Crypto, Logger, Path, FileSystem as FS } from "@modus-ts/platform-node";
import * as DirectPath from "@modus-ts/platform-node/Path";
import * as DirectCrypto from "@modus-ts/platform-node/Crypto";
import * as DirectFS from "@modus-ts/platform-node/FileSystem";
import { toFile } from "@modus-ts/platform-node/Logger";

test("node imports share identities with the portable modules", () => {
  assert.equal(Platform.Console, Console);
  assert.equal(Crypto.Mac, Mac);
  assert.equal(Crypto.Digest, Digest);
  assert.equal(Crypto, DirectCrypto);
  assert.equal(Path, DirectPath);
  assert.equal(FS, DirectFS);
  assert.equal(toFile, Logger.toFile);
  assert.ok(!("toFile" in SharedLogger) && !("Path" in Platform));
  assert.equal(Path.win32.basename("D:\\data\\test.txt"), "test.txt");
  assert.equal(Path.posix.join("data", "a", "..", "b"), "data/b");
});

test("Node digest and HMAC match the portable providers", async () => {
  const secret = Utf8.encode("shared test key");
  const message = "Año nuevo";
  for (const algorithm of ["SHA-256", "SHA-384", "SHA-512"] as const) {
    const digest = (await Digest.digest(message, algorithm)).unwrap();
    assert.deepEqual(Crypto.digest(algorithm, message).unwrap(), digest);
    assert.equal(Crypto.digestBase64(algorithm, message).unwrap(), digest.toBase64());
    const key = (await Mac.key(secret, algorithm)).unwrap();
    const tag = (await Mac.sign(message, key)).unwrap();
    assert.ok(Crypto.timingSafeEqual(Crypto.hmac(algorithm, secret, message).unwrap(), tag));
    assert.equal(Crypto.hmacHex(algorithm, "shared test key", message).unwrap(), tag.toHex());
    assert.ok(!Crypto.timingSafeEqual(tag, tag.subarray(1)));
  }
  assert.equal(Crypto.sha256Hex(Utf8.encode("!abc!").subarray(1, 4)).unwrap(),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.ok(Crypto.hmac("SHA-256", "", message).isErr());
});

test("Node accepts legacy SHA-1 only for synchronous digests", () => {
  const digest = Crypto.digest("SHA-1", "abc").unwrap();
  assert.equal(digest.toHex(), "a9993e364706816aba3e25717850c26c9cd0d89d");
  assert.equal(Crypto.digestBase64("SHA-1", "abc").unwrap(), "qZk+NkcGgWq6PiVxeFDCbJzQ2J0=");
  assert.equal(Crypto.digest("SHA-1", "").unwrap().toHex(), "da39a3ee5e6b4b0d3255bfef95601890afd80709");
  assert.deepEqual(Crypto.digest("SHA-1", Utf8.encode("abc")).unwrap(), digest);
  const tag = Crypto.hmac("SHA-1" as any, "key", "abc");
  assert.ok(tag.isErr() && tag.error instanceof Crypto.CryptoError);
  const unknown = Crypto.digest("MD5" as Crypto.DigestAlgorithm, "abc");
  assert.ok(unknown.isErr() && unknown.error instanceof Crypto.CryptoError);
});

test("Node file operations, errors, strict UTF-8 and logger writes", async t => {
  const files: Platform.FileSystem<string> = FS;
  const root = await mkdtemp(Path.join(tmpdir(), "std-platform-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = Path.join(root, "a", "b");
  const path = Path.join(dir, "file.txt");
  assert.equal((await FS.exists(path)).unwrap(), false);
  const missing = await files.readFile(path);
  assert.ok(missing.isErr() && missing.error instanceof Platform.FileSystemError);
  assert.equal(missing.error.code, "ENOENT");
  assert.ok((await FS.makeDirectory(dir)).isOk());
  assert.ok((await files.writeFile(path, "hé")).isOk());
  assert.equal((await FS.exists(pathToFileURL(path))).unwrap(), true);
  assert.ok((await FS.writeFile(path, "no", { exclusive: true })).isErr());
  assert.ok((await FS.appendFile(path, "!")).isOk());
  assert.equal((await files.readTextFile(path)).unwrap(), "hé!");
  assert.equal((await FS.stat(path)).unwrap().size, 4);
  assert.deepEqual((await FS.readDirectory(dir)).unwrap(), ["file.txt"]);
  assert.ok((await files.writeFile(path, new Uint8Array([255]))).isOk());
  const invalid = await files.readTextFile(path);
  assert.ok(invalid.isErr() && invalid.error instanceof Utf8.DecodeError);
  const logPath = Path.join(root, "events.jsonl");
  const output = Logger.toFile(Logger.formatJson, logPath);
  Logger.create({ logger: output }).info("written");
  assert.ok((await output.close()).isOk());
  assert.equal(JSON.parse((await files.readTextFile(logPath)).unwrap()).message, "written");
});
