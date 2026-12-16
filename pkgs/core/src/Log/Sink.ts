/**
 * Route records to synchronous writers, capture them in memory or batch asynchronous writes.
 *
 * @example
 * ```ts
 * import { Log } from "modus.ts";
 *
 * const sink = Log.Sink.memory();
 * sink(Log.LogRecord.make({ message: "Ready", logLevel: "Info" }));
 * sink.records[0]?.message; // "Ready"
 * ```
 * @module
 */
import type { LogRecord } from "./LogRecord.ts";
import type { Filter } from "./Filter.ts";
import type { Formatter } from "./Formatter.ts";
import { batch, InvalidWindow, type BatchedSink } from "./_batch.ts";
export { InvalidWindow, type BatchedSink };
import { writeConsole } from "./_console.ts";
import { pretty, browserArgs } from "./Formatter.ts";
import type { Result } from "../Result/Result.ts";

/**
 * A function that consumes one event.
 *
 * @category types
 */
export type Sink = (record: LogRecord) => void;

/**
 * Format accepted records and pass the output to a synchronous writer.
 *
 * @category construction
 */
export const write = <T>(format: Formatter<T>, output: (value: T) => void): Sink =>
  record => output(format(record));

/**
 * Apply a predicate before the destination does any work.
 *
 * @category composition
 */
export const filter = (sink: Sink, accept: Filter): Sink => record => {
  if (accept(record)) sink(record);
};

/**
 * Deliver to each destination in order.
 *
 * @category composition
 */
export const combine = (...sinks: Sink[]): Sink => record => {
  for (const sink of sinks) sink(record);
};

/**
 * Capture records by reference for tests. Clear the array to release retained messages.
 *
 * @category construction
 */
export function memory() {
  const records: LogRecord[] = [];
  const sink: Sink = record => { records.push(record); };
  return Object.assign(sink, { records });
}

/**
 * Console methods needed for severity routing.
 *
 * @category types
 */
export type OutputConsole = Pick<Console, "log"> & Partial<Pick<Console, "error" | "warn" | "info" | "debug" | "trace">>;

/**
 * Options for severity-based console routing.
 *
 * @category configuration
 */
export interface ConsoleOptions {
  readonly console?: OutputConsole;
  /** Defaults to pretty output with inspectable objects in browsers. */
  readonly formatter?: Formatter<unknown>;
}

/**
 * Route to the corresponding console method, falling back to log.
 *
 * @category construction
 */
export function console(options: ConsoleOptions = {}): Sink {
  const { formatter, console: target = globalThis.console } = options;
  if (!formatter && typeof window !== "undefined") {
    return record => writeConsole(target, record.logLevel, ...browserArgs(record));
  }
  const render = formatter ?? pretty();
  return record => writeConsole(target, record.logLevel, render(record));
}

/**
 * Settings for ordered delivery. Return an Err from flush for recoverable write failures.
 *
 * @category configuration
 */
export interface BatchOptions<O, E = never> {
  /** Milliseconds from the first pending entry to the next flush. Defaults to 1000. */
  readonly window?: number;
  /** May deliver synchronously or asynchronously. Thrown defects become Panics. */
  readonly flush: (messages: O[]) => void | Result<void, E> | Promise<void | Result<void, E>>;
}

/**
 * Queue formatted output for serialized delivery. Await `close()` to drain pending records.
 *
 * @returns A sink whose `flush()` and `close()` retain the first delivery failure, or
 * `InvalidWindow` unless `window` is an integer from 0 to 2,147,483,647 ms. A thrown or rejected
 * flush callback rejects `flush()` and `close()` with `Panic`.
 * @throws The returned sink throws `Panic` if called after closing or if formatting throws.
 *
 * @category construction
 */
export function batched<T, E = never>(
  format: Formatter<T>, options: BatchOptions<T, E>,
): Result<BatchedSink<LogRecord, E>, InvalidWindow> {
  return batch(format, options);
}
