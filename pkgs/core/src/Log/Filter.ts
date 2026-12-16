/**
 * Select records by severity, category path or custom predicates. Combine filters with short-circuit logic.
 *
 * @example
 * ```ts
 * import { Log } from "modus.ts";
 *
 * const record = Log.LogRecord.make({ message: "Ready", logLevel: "Info" });
 * Log.Filter.level("Warn")(record); // false
 * ```
 * @module
 */
import type { LogRecord } from "./LogRecord.ts";
import { isEnabled, type LogLevel } from "./LogLevel.ts";

/**
 * Return true to forward a record.
 *
 * @category types
 */
export type Filter = (record: LogRecord) => boolean;

/**
 * Include the given level and more severe records.
 *
 * @category filtering
 */
export const level = (minimum: LogLevel): Filter => record => isEnabled(record.logLevel, minimum);

/**
 * Match a category and its descendants by whole path segments.
 *
 * @category filtering
 */
export const category = (...path: string[]): Filter =>
  record => path.every((name, i) => record.category[i] === name);

/**
 * Stop at the first rejection.
 *
 * @category filtering
 */
export const all = (...filters: Filter[]): Filter => record => filters.every(test => test(record));

/**
 * Stop at the first match.
 *
 * @category filtering
 */
export const any = (...filters: Filter[]): Filter => record => filters.some(test => test(record));

/**
 * Invert a predicate.
 *
 * @category filtering
 */
export const not = (filter: Filter): Filter => record => !filter(record);
