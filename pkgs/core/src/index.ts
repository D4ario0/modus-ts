/**
 * Represent expected failures as values with {@link Result} and {@link AsyncResult}.
 * Use {@link TaggedError} to distinguish failures by a literal tag.
 *
 * @packageDocumentation
 */
export * from "./Result/Result.ts";
/** Encode bytes or text and decode standard or URL-safe Base64. */
export * as Base64 from "./Base64/Base64.ts";
/** Encode bytes or text as hexadecimal, decode hex strings and generate random hex. */
export * as Hex from "./Hex/Hex.ts";
/** Encode strings as UTF-8 and detect malformed byte sequences when decoding. */
export * as Utf8 from "./Utf8/Utf8.ts";
/** Parse, validate and serialize JSON with typed failures. */
export * as Json from "./Json/Json.ts";
export { Service } from "./Service/Service.ts";
export * from "./Errors/TaggedError.ts";
/** Define readonly data classes, tagged variants and native errors with typed payloads. */
export * as Data from "./Data/Data.ts";
/** Compare arrays, records and data classes by value or implement custom equality. */
export * as Equal from "./Equal/Equal.ts";
/** Hash values within a process or define custom hashes for domain objects. */
export * as Hash from "./Hash/Hash.ts";
/** Dispatch tagged unions to exhaustive handlers or build reusable matchers. */
export * as Match from "./Match/Match.ts";
/** Validate unknown input with synchronous or asynchronous Standard Schema v1 validators. */
export * as Schema from "./Schema/Schema.ts";
/** Search, split and transform strings, change casing and iterate over lines. */
export * as Str from "./Str/Str.ts";
/** Generate, combine, slice, compare and search byte arrays. */
export * as Bytes from "./Bytes/Bytes.ts";
/** Parse and format numbers, check arithmetic, round values and compute statistics. */
export * as Num from "./Num/Num.ts";
/** Filter, group, sort and batch arrays without mutating them, directly or through a chain. */
export * as Arr from "./Arr/Arr.ts";
/** Inspect, select and update own properties without mutating the source record. */
export * as Obj from "./Obj/Obj.ts";
/** Transform and collect sync or async iterables, decode UTF-8 chunks and split lines. */
export * as Stream from "./Stream/Stream.ts";
export { Iter, AsyncIter, TextStream } from "./Stream/Stream.ts";
/** Combine boolean conditions, choose lazy branches and reduce iterables. */
export * as Bool from "./Bool/Bool.ts";
/** Construct and manipulate dates, times, durations and instants with the standard Temporal API. */
export { Temporal } from "./Temporal/Temporal.ts";
/** Parse dates, times, instants and durations into Temporal values with typed errors. */
export * as DateTime from "./Temporal/DateTime.ts";
/** Run an initializer on first call and return the same value afterwards. */
export * as Thunk from "./Thunk/Thunk.ts";
/** Read, update and subscribe to mutable cells and derive read-only views. */
export * as Ref from "./Ref/Ref.ts";
/** Wrap secrets so string, JSON and console output show REDACTED, then read or wipe them explicitly. */
export * as Redacted from "./Redacted/Redacted.ts";
/** Apply synchronous steps to a value or compose them into a reusable function. */
export { flow, pipe } from "./Function/Function.ts";
/** Write console output, count events and scope groups and timers. */
export * as Console from "./Console/Console.ts";
/** Complete a shared result once and let multiple callers poll or await it. */
export * as Deferred from "./Deferred/Deferred.ts";
/** Sample numbers, choose items and shuffle collections with default or seeded generators. */
export * as Random from "./Random/Random.ts";
/** Limit concurrent work with weighted permits from a local queue or a custom backend. */
export * as Semaphore from "./Semaphore/Semaphore.ts";
/** Store expiring entries, evict least recently used keys and share concurrent loads. */
export * as Cache from "./Cache/Cache.ts";
/** Build retry policies and repeat failed operations with fixed or increasing delays. */
export * as Schedule from "./Schedule/Schedule.ts";
/** Parse calendar schedules, test instants and find previous or upcoming occurrences. */
export * as Cron from "./Cron/Cron.ts";
/** Schedule, replace or cancel a single deadline locally or through a host backend. */
export * as Alarm from "./Alarm/Alarm.ts";
/** Read wall time, measure elapsed time and wait on a system or manual clock. */
export * as Clock from "./Clock/Clock.ts";
/** Create structured log records, filter by severity or category and route formatted output to sinks. */
export * as Log from "./Log/Log.ts";
/** Log messages, configure the default logger or create independent loggers. */
export * as Logger from "./Log/Logger.ts";
