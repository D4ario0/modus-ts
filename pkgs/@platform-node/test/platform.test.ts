import { assertOk, assertError } from "modus.ts/testing";
import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { FileSystem as FS, Path } from "../src/index.ts";

test("Path re-exports node:path", () => {
  assert.equal(Path.win32.basename("D:\\data\\test.txt"), "test.txt");
  assert.equal(Path.posix.join("data", "a", "..", "b"), "data/b");
});

test("FileSystem reads, writes and reports typed errors", async () => {
  const dir = await mkdtemp(join(tmpdir(), "modus-node-"));
  try {
    const file = join(dir, "a.txt");
    assert.equal((await FS.exists(file)).getOrThrow(), false);
    assertOk(await FS.writeFile(file, "año", { exclusive: true }));
    const again = await FS.writeFile(file, "x", { exclusive: true });
    assert.equal(again.errorOrNull()?.code, "EEXIST");
    assert.equal((await FS.readTextFile(pathToFileURL(file))).getOrThrow(), "año");
    assertOk(await FS.appendFile(file, "!"));
    assert.equal((await FS.readTextFile(file)).getOrThrow(), "año!");
    assertOk(await FS.writeFile(file, new Uint8Array([0xff])));
    assertError(await FS.readTextFile(file));
    assert.equal((await FS.readFile(join(dir, "missing"))).errorOrNull()?.code, "ENOENT");
    assert.equal((await FS.exists(file)).getOrThrow(), true);
    assertOk(await FS.makeDirectory(join(dir, "x", "y")));
    assert.deepEqual((await FS.readDirectory(dir)).getOrThrow().sort(), ["a.txt", "x"]);
  } finally { await rm(dir, { recursive: true }); }
});
