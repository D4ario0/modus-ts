/**
 * Represent expected failures as values with {@link Result} and {@link AsyncResult}.
 * Use {@link TaggedError} to distinguish failures by a literal tag.
 *
 * @packageDocumentation
 */
export * from "./Result/Result.ts";
/** Base64, standard and URL-safe alphabets. */
export * as Base64 from "./Base64/Base64.ts";
/** Hexadecimal. */
export * as Hex from "./Hex/Hex.ts";
/** UTF-8: strings to bytes and back, strictly. */
export * as Utf8 from "./Utf8/Utf8.ts";
/** JSON. */
export * as Json from "./Json/Json.ts";
export { Service } from "./Service/Service.ts";
export * from "./Errors/TaggedError.ts";
/** Readonly data classes and native domain errors. */
export * as Data from "./Data/Data.ts";
/** Structural comparison and the custom equality protocol. */
export * as Equal from "./Equal/Equal.ts";
/** Process-local hashing and the custom hashing protocol. */
export * as Hash from "./Hash/Hash.ts";
/** Exhaustive matching for discriminated unions. */
export * as Match from "./Match/Match.ts";
/** Validate unknown input with any Standard Schema v1 implementation. */
export * as Schema from "./Schema/Schema.ts";
/** String transformations, lookups and line handling. */
export * as Str from "./Str/Str.ts";
/** Byte array construction, comparison and search. */
export * as Bytes from "./Bytes/Bytes.ts";
/** Number predicates, parsing, checked arithmetic and statistics. */
export * as Num from "./Num/Num.ts";
/** Immutable array operations and chainable collections. */
export * as Arr from "./Arr/Arr.ts";
/** Shallow operations on plain data records. */
export * as Obj from "./Obj/Obj.ts";
/** Iterable operations and incremental text decoding. */
export * as Stream from "./Stream/Stream.ts";
export { Iter, AsyncIter, TextStream } from "./Stream/Stream.ts";
/** Boolean logic, lazy branching and iterable reductions. */
export * as Bool from "./Bool/Bool.ts";
/** Standard Temporal API with a fallback for runtimes without native support. */
export { Temporal } from "./Temporal/Temporal.ts";
/** Parse text into Temporal values with typed errors. */
export * as DateTime from "./Temporal/DateTime.ts";
/** Mutable cells and derived read-only views with synchronous subscriptions. */
export * as Ref from "./Ref/Ref.ts";
/** Left-to-right composition of synchronous steps. */
export { flow, pipe } from "./Function/Function.ts";
/** Direct output, console groups and timers. */
export * as Console from "./Console/Console.ts";
/** Share one asynchronous result across multiple waiters. */
export * as Deferred from "./Deferred/Deferred.ts";
/** Pseudo-random sampling and independent seeded generators. */
export * as Random from "./Random/Random.ts";
/** Limit concurrent work with weighted permits. */
export * as Semaphore from "./Semaphore/Semaphore.ts";
/** Bounded LRU cache with shared loads. */
export * as Cache from "./Cache/Cache.ts";
/** Retry policies and execution. */
export * as Schedule from "./Schedule/Schedule.ts";
/** Calendar recurrence. */
export * as Cron from "./Cron/Cron.ts";
/** One-shot timers and custom alarm backends. */
export * as Alarm from "./Alarm/Alarm.ts";
/** System and manual time with cancellable waits. */
export * as Clock from "./Clock/Clock.ts";
/** Structured logging: loggers, levels, records, filters, formatters and sinks. */
export * as Log from "./Log/Log.ts";
/** Log messages, configure the default logger or create independent loggers. */
export * as Logger from "./Log/Logger.ts";
