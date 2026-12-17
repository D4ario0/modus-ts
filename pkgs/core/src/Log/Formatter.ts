/**
 * Format records as text, JSON, structured data or browser console arguments without writing them.
 *
 * @example
 * ```ts
 * import { Log } from "modus.ts";
 *
 * const record = Log.LogRecord.make({ message: "Ready", logLevel: "Info" });
 * Log.Formatter.structured(record).message; // "Ready"
 * ```
 * @module
 */
import { isRedacted } from "../Redacted/Redacted.ts";
import type { LogRecord, Options } from "./LogRecord.ts";

/**
 * A synchronous rendering function.
 *
 * @category types
 */
export type Formatter<Output = string> = (record: LogRecord) => Output;

// Copy data properties only. Avoid invoking accessors or toJSON on logged objects.
function snapshot(value: unknown, path = new WeakSet<object>(), depth = 0): unknown {
  if (typeof value === "bigint" || typeof value === "symbol" || typeof value === "function") return String(value);
  if (typeof value === "number" && !Number.isFinite(value)) return String(value);
  if (value === undefined) return "undefined";
  if (value === null || typeof value !== "object") return value;
  if (isRedacted(value)) return value.toString();
  if (path.has(value)) return "[Circular]";
  if (depth >= 32) return "[MaxDepth]";
  path.add(value);
  try {
    const visit = (item: unknown) => snapshot(item, path, depth + 1);
    if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString() : "Invalid Date";
    if (value instanceof Error) return {
      name: value.name, message: value.message, stack: value.stack,
      ...(value.cause === undefined ? {} : { cause: visit(value.cause) }),
    };
    if (value instanceof Map) return Array.from(value, ([k, v]) => [visit(k), visit(v)]);
    if (value instanceof Set) return Array.from(value, visit);
    function property(key: string) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      return descriptor && "value" in descriptor ? visit(descriptor.value) : "[Accessor]";
    }
    if (Array.isArray(value)) return Array.from({ length: value.length }, (_, i) => property(String(i)));
    return Object.fromEntries(Object.keys(value).map(key => [key, property(key)]));
  } finally {
    path.delete(value);
  }
}

const display = (value: unknown): string => typeof value === "string" ? value : JSON.stringify(value);

/**
 * Convert an entry into a JSON-compatible record. Bigints and symbols become strings, cycles become `"[Circular]"`, and `Error` values keep `name`, `message`, `stack` and `cause`.
 *
 * @example
 * ```ts
 * Formatter.structured({ logLevel: "Info", message: "saved", annotations: { rows: 4 } });
 * // { timestamp: "2026-…", level: "INFO", message: "saved", cause: undefined, annotations: { rows: 4 }, spans: {} }
 * ```
 *
 * @category formatting
 */
export const structured = (entry: Options) => ({
  timestamp: (entry.date ?? new Date()).toISOString(),
  level: entry.logLevel.toUpperCase(),
  ...(entry.category?.length ? { category: [...entry.category] } : {}),
  message: snapshot(entry.message),
  cause: entry.cause === undefined ? undefined : snapshot(entry.cause),
  annotations: snapshot(entry.annotations ?? {}) as Record<string, unknown>,
  spans: { ...entry.spans },
});

/**
 * Format a single JSON line without a trailing newline.
 * @example
 * ```ts
 * const line = Formatter.json({ message: { count: 2n }, logLevel: "Info" });
 * JSON.parse(line).message.count; // "2"
 * ```
 * @category formatting
 */
export const json = (entry: Options) => JSON.stringify(structured(entry));

function fields(entry: Options, compact: boolean) {
  const data = structured(entry);
  const parts: string[] = [];
  function append(key: string, value: unknown) {
    const text = display(value);
    const label = key.replace(/[\s="\\\x00-\x1f]/g, "_") || "_";
    if (!compact && typeof value === "object" && value !== null) {
      parts.push(label + "=" + text);
      return;
    }
    parts.push(label + "=" + (/^[^\s="\\\x00-\x1f]+$/.test(text) ? text : JSON.stringify(text)));
  }
  append("timestamp", data.timestamp);
  append("level", data.level);
  if (data.category) append("category", data.category.join("."));
  append("message", data.message);
  if (data.cause !== undefined) append("cause", data.cause);
  for (const [key, ms] of Object.entries(data.spans)) append("span." + key, ms + "ms");
  for (const [key, value] of Object.entries(data.annotations)) append("annotation." + key, value);
  return parts.join(" ");
}

/**
 * Format one line of logfmt (`key=value` pairs). Annotation and span names are prefixed (`annotation.`, `span.`) so they cannot overwrite reserved fields.
 *
 * @example
 * ```ts
 * Formatter.logFmt({ logLevel: "Warn", message: "slow request", annotations: { ms: 250 } });
 * // timestamp=2026-… level=WARN message="slow request" annotation.ms=250
 * ```
 *
 * @category formatting
 */
export const logFmt = (entry: Options) => fields(entry, true);
/**
 * Format labeled text for people reading logs. Like logfmt, except that object values are written as bare JSON instead of a quoted string.
 *
 * @example
 * ```ts
 * Formatter.simple({ logLevel: "Info", message: "saved", annotations: { rows: 4 } });
 * ```
 *
 * @category formatting
 */
export const simple = (entry: Options) => fields(entry, false);

const colors = { Trace: 90, Debug: 36, Info: 32, Warn: 33, Error: 31, Fatal: 35 } as const;

/**
 * Human-readable text options.
 *
 * @category configuration
 */
export interface PrettyOptions {
  readonly colors?: boolean | "auto";
  readonly formatDate?: (date: Date) => string;
}

/**
 * Build a human-readable text formatter. ANSI colors require explicit opt-in.
 *
 * @category formatting
 */
export function pretty(options: PrettyOptions = {}) {
  const color = options.colors === true;
  return (entry: Options) => {
    const [prefix, ...args] = parts(entry, options, color);
    return prefix + " " + args.map(arg => display(snapshot(arg))).join(" ");
  };
}

/**
 * Console arguments that keep browser objects inspectable.
 *
 * @category formatting
 */
export function browserArgs(entry: Options, options: PrettyOptions = {}) {
  return parts(entry, options, false);
}

function parts(entry: Options, options: PrettyOptions, color: boolean): [string, ...unknown[]] {
  const date = entry.date ?? new Date();
  const time = options.formatDate ? options.formatDate(date) : date.toISOString();
  const level = entry.logLevel.toUpperCase();
  const label = color ? `\x1b[${colors[entry.logLevel]}m${level}\x1b[0m` : level;
  const category = entry.category?.length ? " [" + entry.category.join(".") + "]" : "";
  const args = [entry.message];
  if (entry.cause !== undefined) args.push(entry.cause);
  if (entry.annotations && Object.keys(entry.annotations).length) args.push(entry.annotations);
  if (entry.spans && Object.keys(entry.spans).length) args.push(entry.spans);
  return [time + " [" + label + "]" + category, ...args];
}
