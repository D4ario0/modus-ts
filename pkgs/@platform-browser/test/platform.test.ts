import { assertOk, assertError, unwrapError } from "modus.ts/testing";
import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { Utf8 } from "modus.ts";
import * as BrowserFS from "../src/FileSystem.ts";
import { FileSystem, LocalStorage } from "../src/index.ts";

test("entry exports files and storage", () => {
  assert.equal(FileSystem, BrowserFS);
  assert.ok(LocalStorage.make);
});

test("the browser entry imports without Node-only modules", () => {
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", `
    await import("./src/index.ts");
  `], { cwd: new URL("../", import.meta.url), encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
});

test("browser files accept blobs and handles, commit on success and abort on failure", async () => {
  const files = BrowserFS;
  const blob = new Blob(["hé"]);
  assert.equal((await files.readTextFile(blob)).getOrThrow(), "hé");
  assert.deepEqual((await files.readFile({ getFile: async () => blob })).getOrThrow(), Utf8.encode("hé"));
  const invalid = await files.readTextFile(new Blob([new Uint8Array([255])]));
  assert.ok(unwrapError(invalid) instanceof Utf8.DecodeError);
  const calls: unknown[] = [];
  const handle = {
    async createWritable() {
      return {
        async write(data: unknown) { calls.push(data); },
        async close() { calls.push("commit"); },
        async abort() { calls.push("abort"); },
      };
    },
  };
  assertOk(await files.writeFile(handle, "hi"));
  const cause = new DOMException("denied", "NotAllowedError");
  const failed = await files.writeFile({
    async createWritable() {
      return { ...await handle.createWritable(), async write() { throw cause; } };
    },
  }, "fail");
  assertError(failed);
  assert.equal(failed.error.cause, cause);
  assert.equal(failed.error.code, "NotAllowedError");
  assert.deepEqual(calls, ["hi", "commit", "abort"]);
});
