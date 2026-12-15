/**
 * Synchronous destinations for log records. Use batched for asynchronous writes.
 * @module
 */
import type { LogRecord } from "./LogRecord.ts";
import type { Filter } from "./Filter.ts";
import type { Formatter } from "./Formatter.ts";
import { batch } from "./internal/batch.ts";
import { writeConsole } from "./internal/console.ts";
import { pretty, browserArgs } from "./Formatter.ts";
import type { Result } from "modus.ts/Result";

/** A function that consumes one event. */
export type Sink = (record: LogRecord) => void;

/** Format accepted records and pass the output to a synchronous writer. */
export const write = <T>(format: Formatter<T>, output: (value: T) => void): Sink =>
  record => output(format(record));

/** Apply a predicate before the destination does any work. */
export const filter = (sink: Sink, accept: Filter): Sink => record => {
  if (accept(record)) sink(record);
};

/** Deliver to each destination in order. */
export const combine = (...sinks: Sink[]): Sink => record => {
  for (const sink of sinks) sink(record);
};

/** Capture records by reference for tests. Clear the array to release retained messages. */
export function memory() {
  const records: LogRecord[] = [];
  const sink: Sink = record => { records.push(record); };
  return Object.assign(sink, { records });
}

/** Console methods needed for severity routing. */
export type OutputConsole = Pick<Console, "log"> & Partial<Pick<Console, "error" | "warn" | "info" | "debug" | "trace">>;

/** Options for severity-based console routing. */
export interface ConsoleOptions {
  readonly console?: OutputConsole;
  /** Defaults to pretty output with inspectable objects in browsers. */
  readonly formatter?: Formatter<unknown>;
}

/** Route to the corresponding console method, falling back to log. */
export function console(options: ConsoleOptions = {}): Sink {
  const { formatter, console: target = globalThis.console } = options;
  if (!formatter && typeof window !== "undefined") {
    return record => writeConsole(target, record.logLevel, ...browserArgs(record));
  }
  const render = formatter ?? pretty();
  return record => writeConsole(target, record.logLevel, render(record));
}

/** Settings for ordered delivery. Return an Err from flush for recoverable write failures. */
export interface BatchOptions<O, E = never> {
  /** Milliseconds from the first pending entry to the next flush. Defaults to 1000. */
  readonly window?: number;
  /** May deliver synchronously or asynchronously. Thrown defects become Panics. */
  readonly flush: (messages: O[]) => void | Result<void, E> | Promise<void | Result<void, E>>;
}

/** Queue formatted output for serialized delivery. Await close() to drain and check for errors. */
export function batched<T, E = never>(format: Formatter<T>, options: BatchOptions<T, E>) {
  return batch(format, options);
}
