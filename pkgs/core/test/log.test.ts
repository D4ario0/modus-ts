import { Logger as rootLogger } from "modus.ts";
import { assertOk, assertError, unwrapError } from "modus.ts/testing";
import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { Logger, LogLevel, Formatter, LogRecord, Sink, Filter } from "modus.ts/Log";
import { Result, isPanic } from "modus.ts/Result";
import * as Redacted from "modus.ts/Redacted";
import * as logger from "modus.ts/Log/Logger";
import * as levels from "modus.ts/Log/LogLevel";

test("public imports, level ordering, direct and curried comparisons", () => {
  assert.equal(Logger, logger);
  assert.equal(LogLevel, levels);
  const sorted = [...levels.values].sort(levels.Order);
  assert.deepEqual(sorted, ["All", "Trace", "Debug", "Info", "Warn", "Error", "Fatal", "None"]);
  assert.ok(!levels.isLogLevel("constructor") && !levels.isSeverity("None"));
  assert.equal(levels.getOrdinal("Info"), 20000);
  for (const [i, a] of sorted.entries()) for (const [j, b] of sorted.entries()) {
    assert.equal(levels.isLessThan(a, b), i < j);
    assert.equal(levels.isLessThanOrEqualTo(b)(a), i <= j);
    assert.equal(levels.isGreaterThan(b)(a), i > j);
    assert.equal(levels.isGreaterThanOrEqualTo(a, b), i >= j);
    assert.equal(levels.Equivalence(a, b), i === j);
    if (levels.isSeverity(a)) assert.equal(levels.isEnabled(a, b), i >= j);
  }
});

const event = LogRecord.make({
  message: 'hello "world"\nsecond line',
  date: new Date("2025-01-02T03:04:05Z"),
  logLevel: "Warn",
  annotations: { service: "web api", retries: 0 },
  spans: { db: 5 },
});

test("formatters retain context, avoid multiline logfmt and handle cyclic input", () => {
  const fields = Formatter.logFmt(event);
  assert.ok(fields.includes("timestamp=2025-01-02T03:04:05.000Z level=WARN"));
  assert.ok(fields.includes("message=" + JSON.stringify(event.message)));
  assert.ok(fields.includes('annotation.service="web api"'));
  assert.ok(fields.includes("span.db=5ms"));
  assert.ok(!fields.includes("\n"));
  const item = { x: 1n };
  const message = { item, other: item, get secret() { return assert.fail(); } };
  Object.assign(message, { self: message });
  const line = Formatter.json({ ...event, message, cause: Error("network") });
  const parsed = JSON.parse(line);
  assert.deepEqual(parsed.message, { item: { x: "1" }, other: { x: "1" }, secret: "[Accessor]", self: "[Circular]" });
  assert.equal(parsed.cause.message, "network");
  assert.deepEqual(parsed.annotations, event.annotations);
  assert.deepEqual(parsed.spans, { db: 5 });
  assert.equal(parsed.level, "WARN");
  assert.ok(Formatter.simple(event).includes("WARN"));
});

test("composition and independent filtering", () => {
  const sink = Sink.memory();
  const entries = sink.records;
  const parent = Logger.make({
    sinks: [Sink.combine(sink, sink)], minimumLevel: "Warn", annotations: { a: 1, b: 1 },
  });
  const child = parent.with({ b: 2 });
  child.info("skip");
  child.warn("show", { a: 2 });
  parent.fatal("parent");
  assert.equal(entries.length, 4);
  assert.equal(entries[0]!.date, entries[1]!.date);
  assert.deepEqual(entries[0]!.annotations, { a: 2, b: 2 });
  assert.deepEqual(entries[2]!.annotations, { a: 1, b: 1 });
  assert.equal(parent.isEnabled("Debug"), false);
  Logger.make({ minimumLevel: "None", sinks: [sink] }).fatal("skip");
  assert.equal(entries.length, 4);

});

test("categories and bound fields compose independently", () => {
  const entries: LogRecord.LogRecord[] = [];
  const category = ["billing"];
  const app = Logger.make({ category, sinks: [entry => entries.push(entry)] });
  category.push("ignored");
  const invoices = app.child("invoices");
  const request = invoices.with({ id: 1, retries: 0 }).child("save");
  request.info("saved", { retries: 2 });
  invoices.info("idle");
  app.info("ready");
  assert.deepEqual(entries.map(e => e.category), [
    ["billing", "invoices", "save"], ["billing", "invoices"], ["billing"],
  ]);
  assert.deepEqual(entries.map(e => e.annotations), [{ id: 1, retries: 2 }, {}, {}]);
  assert.deepEqual(JSON.parse(Formatter.json(entries[0]!)).category, entries[0]!.category);
  assert.match(Formatter.logFmt(entries[0]!), /category=billing\.invoices\.save /);
  assert.ok(!("category" in Formatter.structured(event)));
});

test("console routing and pretty destinations", () => {
  const calls: unknown[][] = [];
  const capture = (method: string) => (...args: unknown[]) => { calls.push([method, ...args]); };
  const target = { log: capture("log"), warn: capture("warn"), error: capture("error") };
  const sink = Sink.console({ formatter: e => e.message, console: target });
  for (const logLevel of ["Info", "Warn", "Error", "Fatal"] as const) sink({ ...event, logLevel });
  assert.deepEqual(calls.map(c => c[0]), ["log", "warn", "error", "error"]);
  Sink.console({ console: target, formatter: Formatter.pretty({ formatDate: () => "now" }) })(event);
  assert.match(String(calls[4]![1]), /^now \[WARN\]/);
  const browser = Formatter.browserArgs({ ...event, category: ["app", "db"] });
  assert.equal(browser[1], event.message);
  assert.match(browser[0], /\[WARN\] \[app\.db\]/);
});

test("batch flushes serialize async deliveries and close drains exactly once", async () => {
  const batches: string[][] = [];
  const gate = Promise.withResolvers<void>();
  const sink = Sink.batched(e => String(e.message), {
    async flush(values) { batches.push(values); await gate.promise; },
  }).getOrThrow();
  sink(event);
  sink(event);
  const first = sink.flush();
  sink({ ...event, message: "last" });
  const last = sink.close();
  await Promise.resolve();
  assert.deepEqual(batches, [[event.message, event.message]]);
  gate.resolve();
  assertOk(await first);
  assertOk(await last);
  assertOk(await sink.close());
  assert.deepEqual(batches[1], ["last"]);
  assert.equal(batches.length, 2);
  assert.throws(() => sink(event), isPanic);
});

test("timer deliveries and failures are observable through close", async () => {
  const delivered = Promise.withResolvers<void>();
  const sink = Sink.batched(Formatter.json, {
    window: 0, flush() { delivered.resolve(); return Result.error("disk"); },
  }).getOrThrow();
  sink(event);
  await delivered.promise;
  const result = await sink.close();
  assertError(result, "disk");
  const failure = Sink.batched(Formatter.json, { flush() { throw Error("bug"); } }).getOrThrow();
  failure(event);
  await assert.rejects(failure.close(), isPanic);
  for (const window of [-1, 1.5, Number.NaN, 2 ** 31]) {
    const invalid = Sink.batched(Formatter.json, { window, flush() {} });
    assert.equal(unwrapError(invalid)._tag, "Log.InvalidWindow");
  }
  assertOk(Sink.batched(Formatter.json, { window: 2 ** 31 - 1, flush() {} }));
});

test("explicit trace destinations", () => {
  const events: string[] = [];
  Sink.write(Formatter.structured, entry => events.push(entry.level))(event);
  assert.deepEqual(events, ["WARN"]);
});

test("filters apply only to their destination", () => {
  const all = Sink.memory();
  const errors = Sink.memory();
  const app = Logger.make({ sinks: [all, Sink.filter(errors, Filter.level("Error"))] });
  app.info("start");
  app.error("failed");
  assert.deepEqual(all.records.map(e => e.message), ["start", "failed"]);
  assert.deepEqual(errors.records.map(e => e.message), ["failed"]);
});

test("root and subpath share a replaceable default without changing derived loggers", () => {
  const first = Sink.memory();
  const second = Sink.memory();
  const { info } = rootLogger;
  assert.equal(Logger.create, Logger.make);
  try {
    rootLogger.configure({ minimumLevel: "Warn", sinks: [first], annotations: { service: "app" } });
    assert.equal(logger.isEnabled("Info"), false);
    info("filtered");
    const child = rootLogger.child("http");
    const request = rootLogger.with({ id: 1 });
    const independent = Logger.make({ sinks: [first] });
    Logger.configure({ sinks: [second] });
    info("ready");
    child.warn("slow");
    request.error("failed");
    independent.info("local");
    assert.deepEqual(first.records.map(r => r.message), ["slow", "failed", "local"]);
    assert.deepEqual(first.records[0]?.category, ["http"]);
    assert.deepEqual(first.records[1]?.annotations, { service: "app", id: 1 });
    assert.deepEqual(second.records.map(r => r.message), ["ready"]);
    assert.deepEqual(second.records[0]?.annotations, {});
    Logger.configure({ minimumLevel: "None" });
  } finally {
    rootLogger.reset();
  }
  assert.ok(Logger.isEnabled("Info"));
  assert.ok(!Logger.isEnabled("Debug"));
});

test("formatters print redacted values as their placeholder", () => {
  const token = Redacted.make("sk-live-123", { label: "api" });
  const line = Formatter.json({ ...LogRecord.make({ message: "x", logLevel: "Info" }), message: { token, nested: [token] } });
  assert.ok(!line.includes("sk-live-123"));
  assert.deepEqual(JSON.parse(line).message, { token: "REDACTED:api", nested: ["REDACTED:api"] });
});
