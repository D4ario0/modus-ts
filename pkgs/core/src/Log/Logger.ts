/**
 * Log to the console at `Info` and above. Use `configure` to replace the default,
 * `make` for an independent logger and `child` or `with` to bind context.
 *
 * Sinks run in order. A filter or sink that throws causes a `Panic`.
 * Formatters do not redact secrets unless you wrap them in `Redacted`, which prints as its placeholder. For file output see `@modus.ts/node`.
 *
 * @example
 * ```ts
 * import { Logger } from "modus.ts";
 *
 * Logger.with({ requestId: "r1" }).info("Invoice saved");
 * ```
 * @module
 */
import { guard } from "./_guard.ts";
import { isEnabled as levelEnabled, type LogLevel, type Severity } from "./LogLevel.ts";
import { make as makeRecord, type Fields } from "./LogRecord.ts";
import { console as consoleSink, type Sink } from "./Sink.ts";
import type { Filter } from "./Filter.ts";

/** Per-instance settings. Each call to make has its own threshold and annotations. */
export interface Settings {
  /** Initial category path, for example ["billing", "invoices"]. */
  readonly category?: readonly string[];
  /** Delivered in order. Defaults to pretty console output. An empty list silences this logger. */
  readonly sinks?: readonly Sink[];
  /** Applied after the level check and before delivery to any destination. */
  readonly filter?: Filter;
  /** Inclusive minimum severity. Defaults to Info. */
  readonly minimumLevel?: LogLevel;
  /** Context fields, such as service and request identifiers. */
  readonly annotations?: Fields;
}

/**
 * Create an independent logger. Later calls to {@link configure} do not change it.
 * @returns Independent logging methods. Each severity method accepts a message,
 *   optional annotations and an optional cause. Per-call annotations override
 *   child and parent values. Use `isEnabled` before computing expensive messages.
 * @example
 * ```ts
 * const app = Logger.make({ minimumLevel: "Warn" });
 * app.warn("slow request", { durationMs: 250 });
 * ```
 * @category construction
 */
export function make(settings: Settings = {}) {
  const { minimumLevel = "Info", filter } = settings;
  const sinks = settings.sinks?.slice() ?? [consoleSink()];
  const inherited = { minimumLevel, sinks, filter };
  const category = Object.freeze([...(settings.category ?? [])]);
  const context = { ...settings.annotations };
  const enabled = (level: Severity) => levelEnabled(level, minimumLevel);
  function log(logLevel: Severity, message: unknown, annotations?: Fields, cause?: unknown) {
    if (!sinks.length || !enabled(logLevel)) return;
    const record = makeRecord({ category, logLevel, message, cause, annotations: { ...context, ...annotations } });
    guard("Logger.make", () => {
      if (filter && !filter(record)) return;
      for (const sink of sinks) sink(record);
    });
  }
  const emit = (level: Severity) => (message: unknown, annotations?: Fields, cause?: unknown) =>
    log(level, message, annotations, cause);
  const withFields = (annotations: Fields) =>
    make({ ...inherited, category, annotations: { ...context, ...annotations } });
  return {
    log, isEnabled: enabled,
    trace: emit("Trace"), debug: emit("Debug"), info: emit("Info"),
    warn: emit("Warn"), error: emit("Error"), fatal: emit("Fatal"),
    with: withFields,
    child: (name: string) =>
      make({ ...inherited, category: [...category, name], annotations: context }),
  };
}

/** An application logger with severity methods and contextual children. */
export type Logger = ReturnType<typeof make>;

/**
 * @deprecated Use {@link make} for an independent logger.
 * @category construction
 */
export const create = make;

let current: Logger | undefined;
const defaultLogger = () => current ??= make();

/**
 * Replace the module's default logger. Omitted settings revert to their defaults.
 * Existing children and independent loggers keep their settings. Use `with` for request context.
 * @example
 * ```ts
 * Logger.configure({ minimumLevel: "Warn" });
 * Logger.warn("Retry scheduled");
 * ```
 * @category configuration
 */
export function configure(settings: Settings): void {
  current = make(settings);
}

/**
 * Restore pretty console output at Info and above on the next call.
 * @category configuration
 */
export function reset(): void {
  current = undefined;
}

/**
 * Check the default logger's severity threshold before computing a message.
 * @category configuration
 */
export const isEnabled = (level: Severity): boolean => defaultLogger().isEnabled(level);
/**
 * Derive a logger with an additional category from the current default.
 * @category context
 */
export const child = (name: string): Logger => defaultLogger().child(name);
/**
 * Bind context without modifying the default logger.
 * @category context
 */
const withFields = (fields: Fields): Logger => defaultLogger().with(fields);
export { withFields as with };

/**
 * Write at the supplied severity. Per-call annotations override bound fields.
 * @throws `Panic` if the filter or a sink throws.
 * @category logging
 */
export const log: Logger["log"] = (...args) => defaultLogger().log(...args);
/**
 * Write a Trace message to the default logger.
 * @category logging
 */
export const trace: Logger["trace"] = (...args) => defaultLogger().trace(...args);
/**
 * Write a Debug message to the default logger.
 * @category logging
 */
export const debug: Logger["debug"] = (...args) => defaultLogger().debug(...args);
/**
 * Write an Info message to the default logger.
 * @category logging
 */
export const info: Logger["info"] = (...args) => defaultLogger().info(...args);
/**
 * Write a Warn message to the default logger.
 * @category logging
 */
export const warn: Logger["warn"] = (...args) => defaultLogger().warn(...args);
/**
 * Write an Error message to the default logger.
 * @category logging
 */
export const error: Logger["error"] = (...args) => defaultLogger().error(...args);
/**
 * Write a Fatal message to the default logger.
 * @category logging
 */
export const fatal: Logger["fatal"] = (...args) => defaultLogger().fatal(...args);
