import assert from "node:assert/strict";
import { test } from "node:test";
import { Console, Logger, LogLevel, Result, isPanic } from "modus.ts";
import * as output from "modus.ts/console";
import * as logger from "modus.ts/logger";
import * as levels from "modus.ts/logger/LogLevel";

test("public imports, level ordering, direct and curried comparisons", () => {
  assert.equal(Console, output);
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

test("console scopes preserve receivers, nesting, results and cleanup on defects", async () => {
  const calls: string[] = [];
  const target = {
    ...console,
    groupCollapsed(label: string) { assert.equal(this, target); calls.push(label); },
    groupEnd() { calls.push("end"); },
    time(label?: string) { calls.push("start " + label); },
    timeEnd(label?: string) { calls.push("stop " + label); },
    log(value: string) { calls.push(value); },
  };
  const c = Console.make(target);
  const result = c.withGroup(() => c.withTime(async () => {
    await Promise.resolve();
    c.log("task");
    return 7;
  }, "timer"), { label: "group", collapsed: true });
  assert.deepEqual(calls, ["group", "start timer"]);
  assert.equal(await result, 7);
  assert.deepEqual(calls, ["group", "start timer", "task", "stop timer", "end"]);
  assert.equal(c.consoleWith(v => v), target);
  assert.equal(c.withTime(() => 4, "sync"), 4);
  const cause = Error("failure");
  const panic = (e: unknown) => isPanic(e) && e.cause === cause;
  assert.throws(() => c.withTime(() => { throw cause; }, "sync"), panic);
  await assert.rejects(c.withGroup(async () => { throw cause; }, { collapsed: true, label: "failure" }), panic);
  assert.deepEqual(calls.slice(-4), ["start sync", "stop sync", "failure", "end"]);
});

const event = {
  message: 'hello "world"\nsecond line',
  date: new Date("2025-01-02T03:04:05Z"),
  logLevel: "Warn",
  annotations: { service: "web api", retries: 0 },
  spans: { db: 5 },
} as const;

test("formatters retain context, avoid multiline logfmt and handle cyclic input", () => {
  const fields = Logger.formatLogFmt.log(event);
  assert.ok(fields.includes("timestamp=2025-01-02T03:04:05.000Z level=WARN"));
  assert.ok(fields.includes("message=" + JSON.stringify(event.message)));
  assert.ok(fields.includes('annotation.service="web api"'));
  assert.ok(fields.includes("span.db=5ms"));
  assert.ok(!fields.includes("\n"));
  const item = { x: 1n };
  const message = { item, other: item, get secret() { return assert.fail(); } };
  Object.assign(message, { self: message });
  const line = Logger.formatJson.log({ ...event, message, cause: Error("network") });
  const parsed = JSON.parse(line);
  assert.deepEqual(parsed.message, { item: { x: "1" }, other: { x: "1" }, secret: "[Accessor]", self: "[Circular]" });
  assert.equal(parsed.cause.message, "network");
  assert.deepEqual(parsed.annotations, event.annotations);
  assert.deepEqual(parsed.spans, { db: 5 });
  assert.equal(parsed.level, "WARN");
  assert.ok(Logger.formatSimple.log(event).includes("WARN"));
});

test("typed transformations, composition and independent filtering", () => {
  const number = Logger.make((entry: Logger.Options<number>) => entry.message);
  const double = Logger.map(number, n => n * 2);
  assert.equal(double.log({ ...event, message: 2 }), 4);
  assert.equal(Logger.map((n: number) => String(n))(double).log({ ...event, message: 3 }), "6");
  const entries: Logger.Options[] = [];
  const sink = Logger.make(e => { entries.push(e); });
  const parent = Logger.create({
    logger: Logger.combine(sink, sink), minimumLevel: "Warn", annotations: { a: 1, b: 1 },
  });
  const child = parent.child({ b: 2 });
  child.info("skip");
  child.warn("show", { a: 2 });
  parent.fatal("parent");
  assert.equal(entries.length, 4);
  assert.equal(entries[0].date, entries[1].date);
  assert.deepEqual(entries[0].annotations, { a: 2, b: 2 });
  assert.deepEqual(entries[2].annotations, { a: 1, b: 1 });
  assert.equal(parent.isEnabled("Debug"), false);
  Logger.create({ minimumLevel: "None", logger: sink }).fatal("skip");
  assert.equal(entries.length, 4);
  assert.throws(() => Logger.make(() => { throw Error("bug"); }).log(event), isPanic);
});

test("categories and bound fields compose independently", () => {
  const entries: Logger.Options[] = [];
  const category = ["billing"];
  const app = Logger.create({ category, logger: { log(entry) { entries.push(entry); } } });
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
  assert.deepEqual(JSON.parse(Logger.formatJson.log(entries[0])).category, entries[0].category);
  assert.match(Logger.formatLogFmt.log(entries[0]), /category=billing\.invoices\.save /);
  assert.ok(!("category" in Logger.formatStructured.log(event)));
});

test("console routing and pretty destinations", () => {
  const calls: unknown[][] = [];
  const capture = (method: string) => (...args: unknown[]) => { calls.push([method, ...args]); };
  const target = { log: capture("log"), warn: capture("warn"), error: capture("error") };
  const msg = Logger.make(e => e.message);
  const sink = Logger.withLeveledConsole(msg, target);
  for (const logLevel of ["Info", "Warn", "Error", "Fatal"] as const) sink.log({ ...event, logLevel });
  Logger.withConsoleLog(msg, target).log(event);
  Logger.withConsoleError(msg, target).log(event);
  assert.deepEqual(calls.map(c => c[0]), ["log", "warn", "error", "error", "log", "error"]);
  Logger.consolePrettyTty({ console: target, colors: false, formatDate: () => "now" }).log(event);
  assert.match(String(calls[6][1]), /^now \[WARN\]/);
  Logger.consolePrettyBrowser({ console: target }).log(event);
  assert.equal(calls[7][2], event.message);
  for (const mode of ["tty", "browser"] as const) {
    Logger.consolePretty({ console: target, mode }).log({ ...event, category: ["app", "db"] });
    assert.match(String(calls.at(-1)![1]), /\[WARN\] \[app\.db\]/);
  }
});

test("batch flushes serialize async deliveries and close drains exactly once", async () => {
  const batches: string[][] = [];
  const gate = Promise.withResolvers<void>();
  const sink = Logger.batched(Logger.make((e: Logger.Options<string>) => e.message), {
    async flush(values) { batches.push(values); await gate.promise; },
  });
  sink.log(event);
  sink.log(event);
  const first = sink.flush();
  sink.log({ ...event, message: "last" });
  const last = sink.close();
  await Promise.resolve();
  assert.deepEqual(batches, [[event.message, event.message]]);
  gate.resolve();
  assert.ok((await first).isOk() && (await last).isOk() && (await sink.close()).isOk());
  assert.deepEqual(batches[1], ["last"]);
  assert.equal(batches.length, 2);
  assert.throws(() => sink.log(event), isPanic);
});

test("timer deliveries and failures are observable through close", async () => {
  const delivered = Promise.withResolvers<void>();
  const sink = Logger.batched(Logger.formatJson, {
    window: 0, flush() { delivered.resolve(); return Result.err("disk"); },
  });
  sink.log(event);
  await delivered.promise;
  const result = await sink.close();
  assert.ok(result.isErr() && result.error === "disk");
  const failure = Logger.batched(Logger.formatJson, { flush() { throw Error("bug"); } });
  failure.log(event);
  await assert.rejects(failure.close(), isPanic);
  assert.throws(() => Logger.batched(Logger.formatJson, { window: -1, flush() {} }), RangeError);
});

test("reusable scopes and explicit trace destinations", t => {
  const counts: string[] = [];
  for (const key of ["group", "groupEnd", "time", "timeEnd"] as const) {
    t.mock.method(globalThis.console, key, () => counts.push(key));
  }
  const measure = Console.withTime("task");
  const grouped = Console.withGroup({ label: "work" });
  assert.equal(grouped(() => measure(() => 42)), 42);
  assert.deepEqual(counts, ["group", "time", "timeEnd", "groupEnd"]);
  const events: string[] = [];
  Logger.tracerLogger(entry => { events.push(entry.level); }).log(event);
  assert.deepEqual(events, ["WARN"]);
});
