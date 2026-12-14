import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { Console, Digest, Logger as SharedLogger, Utf8 } from "modus-ts";
import * as Platform from "modus-ts/platform";
import * as Browser from "@modus-ts/platform-browser";
import * as BrowserFS from "@modus-ts/platform-browser/FileSystem";

test("browser entry shares identities and exposes only host capabilities", () => {
  assert.equal(Platform.Console, Console);
  assert.equal(Browser.Logger, SharedLogger);
  assert.equal(Browser.Crypto.Digest, Digest);
  assert.equal(Browser.FileSystem, BrowserFS);
  assert.ok(!("Path" in Browser));
});

test("shared and browser import graphs do not resolve Node built-ins", () => {
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", `
    import { registerHooks, isBuiltin } from "node:module";
    registerHooks({
      resolve(id, context, next) {
        if (isBuiltin(id)) throw Error("Node module in portable graph: " + id);
        return next(id, context);
      }
    });
    for (const id of ["modus-ts", "modus-ts/platform", "@modus-ts/platform-browser"]) await import(id);
  `], { cwd: new URL("../", import.meta.url), encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
});

test("browser files accept blobs and handles, commit on success and abort on failure", async () => {
  const files: Platform.FileSystem<Blob | BrowserFS.ReadHandle, BrowserFS.WriteHandle> = BrowserFS;
  const blob = new Blob(["hé"]);
  assert.equal((await files.readTextFile(blob)).unwrap(), "hé");
  assert.deepEqual((await files.readFile({ getFile: async () => blob })).unwrap(), Utf8.encode("hé"));
  const invalid = await files.readTextFile(new Blob([new Uint8Array([255])]));
  assert.ok(invalid.isErr() && invalid.error instanceof Utf8.DecodeError);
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
  assert.ok((await files.writeFile(handle, "hi")).isOk());
  const cause = new DOMException("denied", "NotAllowedError");
  const failed = await files.writeFile({
    async createWritable() {
      return { ...await handle.createWritable(), async write() { throw cause; } };
    },
  }, "fail");
  assert.ok(failed.isErr() && failed.error.cause === cause && failed.error.code === "NotAllowedError");
  assert.deepEqual(calls, ["hi", "commit", "abort"]);
});
