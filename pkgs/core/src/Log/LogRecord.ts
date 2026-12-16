/**
 * Capture a message, severity and context in a timestamped record for filters, formatters and sinks.
 *
 * @example
 * ```ts
 * import { Log } from "modus.ts";
 *
 * const record = Log.LogRecord.make({ message: "Ready", logLevel: "Info" });
 * record.category; // []
 * ```
 * @module
 */
import type { Severity } from "./LogLevel.ts";

/**
 * Context values keyed by annotation name.
 *
 * @category types
 */
export type Fields = Readonly<Record<string, unknown>>;

/**
 * One entry. Spans contain elapsed milliseconds keyed by label.
 *
 * @category configuration
 */
export interface Options<Message = unknown> {
  /** Payload passed to formatters without string coercion. */
  readonly message: Message;
  readonly logLevel: Severity;
  /** Event time. Defaults to the current time when formatting. */
  readonly date?: Date;
  /** Optional error or other diagnostic value. */
  readonly cause?: unknown;
  /** Context fields, such as service and request identifiers. */
  readonly annotations?: Fields;
  /** Elapsed milliseconds by span name. */
  readonly spans?: Readonly<Record<string, number>>;
  /** Hierarchical source path, from the application to the component. */
  readonly category?: readonly string[];
}

/**
 * A complete event with a timestamp, category path and context.
 *
 * @category types
 */
export interface LogRecord<Message = unknown> extends Options<Message> {
  readonly date: Date;
  readonly category: readonly string[];
  readonly annotations: Fields;
}

/**
 * Capture the time and copy the category and context. Payloads remain by reference.
 *
 * @category construction
 */
export function make<M>(entry: Options<M>): LogRecord<M> {
  return Object.freeze({
    ...entry,
    date: entry.date ?? new Date(),
    category: Object.freeze([...(entry.category ?? [])]),
    annotations: Object.freeze({ ...entry.annotations }),
  });
}
