import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Logger } from "modus-ts";
import { toFile, FileError } from "@modus-ts/platform-node/Logger";

const event = {
  message: 'hello "world"\nsecond line',
  date: new Date("2025-01-02T03:04:05Z"),
  logLevel: "Warn",
  annotations: { service: "web api", retries: 0 },
  spans: { db: 5 },
} as const;

test("Node file appends JSON lines and reports write errors", async t => {
  const dir = await mkdtemp(join(tmpdir(), "std-log-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, "events.jsonl");
  const file = toFile(Logger.formatJson, path);
  Logger.create({ logger: file }).info("first");
  assert.ok((await file.flush()).isOk());
  file.log(event);
  assert.ok((await file.close()).isOk());
  const lines = (await readFile(path, "utf8")).trim().split("\n");
  assert.deepEqual(lines.map(line => JSON.parse(line).message), ["first", event.message]);
  const bad = toFile(Logger.formatJson, join(dir, "missing", "log"));
  bad.log(event);
  const result = await bad.close();
  assert.ok(result.isErr() && result.error instanceof FileError);
});
