/**
 * Select records by severity, category or any application field.
 * @module
 */
import type { LogRecord } from "./LogRecord.ts";
import { isEnabled, type LogLevel } from "./LogLevel.ts";

/** Return true to forward a record. */
export type Filter = (record: LogRecord) => boolean;

/** Include the given level and more severe records. */
export const level = (minimum: LogLevel): Filter => record => isEnabled(record.logLevel, minimum);

/** Match a category and its descendants by whole path segments. */
export const category = (...path: string[]): Filter =>
  record => path.every((name, i) => record.category[i] === name);

/** Stop at the first rejection. */
export const all = (...filters: Filter[]): Filter => record => filters.every(test => test(record));

/** Stop at the first match. */
export const any = (...filters: Filter[]): Filter => record => filters.some(test => test(record));

/** Invert a predicate. */
export const not = (filter: Filter): Filter => record => !filter(record);
