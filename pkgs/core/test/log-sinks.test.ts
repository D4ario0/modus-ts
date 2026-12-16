import { assertError } from "modus.ts/testing";
import assert from "node:assert/strict";
import { test, vi } from "vite-plus/test";
import { isPanic, Result } from "modus.ts/Result";
import { Logger, Filter, Formatter, LogRecord, Sink } from "modus.ts/Log";
import * as filters from "modus.ts/Log/Filter";
import * as formatters from "modus.ts/Log/Formatter";
import * as records from "modus.ts/Log/LogRecord";
import * as sinks from "modus.ts/Log/Sink";

test("public modules and standalone record formatting", () => {
  assert.equal(Filter, filters);
  assert.equal(Formatter, formatters);
  assert.equal(LogRecord, records);
  assert.equal(Sink, sinks);
  const category = ["db"];
  const annotations = { id: 1 };
  const record = LogRecord.make({ logLevel: "Warn", message: "slow", date: new Date(0), category, annotations });
  category.push("ignored");
  annotations.id = 2;
  assert.equal(Formatter.pretty({ formatDate: () => "now" })(record), 'now [WARN] [db] slow {"id":1}');
  assert.equal(JSON.parse(Formatter.json(record)).timestamp, "1970-01-01T00:00:00.000Z");
  assert.match(Formatter.logFmt(record), /category=db/);
  assert.deepEqual(Formatter.structured(record).annotations, { id: 1 });
});

test("children inherit the pipeline and siblings share a single record per event", () => {
  const all = Sink.memory();
  const selected = Sink.memory();
  const lines: string[] = [];
  const output = Sink.write(record => record.message, value => lines.push(String(value)));
  const destinations = [all, Sink.filter(Sink.combine(selected, output), Filter.all(
    Filter.category("app", "db"), Filter.level("Warn"),
  ))];
  let checks = 0;
  const app = Logger.make({
    category: ["app"], annotations: { service: "billing" }, sinks: destinations,
    filter: Filter.all(record => { checks++; return !record.annotations.private; },
      Filter.any(Filter.not(Filter.category("app", "health")), Filter.level("Error"))),
  });
  destinations.length = 0;
  const db = app.child("db").with({ id: 1 }).child("query");
  db.debug("below threshold");
  db.warn("hidden", { private: true });
  db.info("start");
  db.error("timeout", { id: 2 });
  app.child("db2").warn("different path");
  app.child("health").info("ping");
  app.child("health").error("offline");
  assert.equal(checks, 6);
  assert.deepEqual(lines, ["timeout"]);
  assert.deepEqual(all.records.map(record => record.message), ["start", "timeout", "different path", "offline"]);
  assert.equal(selected.records[0], all.records[1]);
  assert.deepEqual(selected.records[0]!.annotations, { service: "billing", id: 2 });
  assert.deepEqual(selected.records[0]!.category, ["app", "db", "query"]);
});

test("console routing preserves the receiver and filtering skips rendering", () => {
  const calls: unknown[] = [];
  const target = {
    log(value: unknown) { calls.push(value); },
    error(value: unknown) { assert.equal(this, target); calls.push(value); },
  };
  let renders = 0;
  const output = Sink.console({ console: target, formatter: record => {
    renders++;
    return record.logLevel;
  } });
  const app = Logger.make({ sinks: [Sink.filter(output, Filter.level("Warn"))] });
  app.info("ignored");
  app.warn("fallback");
  app.fatal("error");
  assert.deepEqual(calls, ["Warn", "Fatal"]);
  assert.equal(renders, 2);
});

test("empty sinks disable output and callback defects become Panics", () => {
  const info = vi.spyOn(console, "info").mockImplementation(() => {});
  Logger.make({ sinks: [] }).info("silent");
  assert.equal(info.mock.calls.length, 0);
  Logger.make().info("default");
  assert.equal(info.mock.calls.length, 1);
  info.mockRestore();
  const fail = () => { throw Error("bug"); };
  assert.throws(() => Logger.make({ filter: fail }).warn("test"), isPanic);
  assert.throws(() => Logger.make({ sinks: [fail] }).warn("test"), isPanic);
});

test("batched sinks deliver formatted values and preserve write errors through close", async () => {
  const lines: string[] = [];
  const sink = Sink.batched(Formatter.json, {
    async flush(values) {
      lines.push(...values);
      return Result.error("disk");
    },
  }).getOrThrow();
  const app = Logger.make({ sinks: [sink] });
  app.info("one");
  app.info("two");
  assertError(await sink.flush());
  const result = await sink.close();
  assertError(result, "disk");
  assert.deepEqual(lines.map(line => JSON.parse(line).message), ["one", "two"]);
  assert.throws(() => app.info("closed"), isPanic);
});
