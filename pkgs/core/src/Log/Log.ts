/**
 * Create structured log records, filter by severity or category and route formatted output to sinks.
 *
 * @example
 * ```ts
 * import { Log } from "modus.ts";
 *
 * const sink = Log.Sink.memory();
 * sink(Log.LogRecord.make({ message: "Ready", logLevel: "Info" }));
 * sink.records.length; // 1
 * ```
 * @module
 */
export * as Logger from "./Logger.ts";
/** Compare severity levels and check whether a message meets a threshold. */
export * as LogLevel from "./LogLevel.ts";
/** Capture a message, severity and context in a timestamped record for filters, formatters and sinks. */
export * as LogRecord from "./LogRecord.ts";
/** Select records by severity, category path or custom predicates. Combine filters with short-circuit logic. */
export * as Filter from "./Filter.ts";
/** Format records as text, JSON, structured data or browser console arguments without writing them. */
export * as Formatter from "./Formatter.ts";
/** Route records to synchronous writers, capture them in memory or batch asynchronous writes. */
export * as Sink from "./Sink.ts";
