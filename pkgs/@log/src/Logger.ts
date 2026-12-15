/**
 * Create a local logger with a minimum severity, context and one or more sinks.
 * Each accepted entry goes to the configured sinks in order. Children inherit the
 * settings and can bind additional fields or extend the category path.
 * Formatters do not redact secrets. For file output see `@modus.ts/platform-node`.
 *
 * @example
 * ```ts
 * import { Logger, Sink, Formatter, Filter } from "@modus.ts/log";
 *
 * const app = Logger.create({
 *   sinks: [Sink.filter(Sink.console({ formatter: Formatter.json }), Filter.level("Warn"))],
 *   annotations: { service: "billing" },
 * });
 * app.child("invoices").with({ requestId: "r1" }).warn("retry scheduled");
 * ```
 * @module
 */
import { guard } from "./internal/guard.ts";
import { isEnabled, type LogLevel, type Severity } from "./LogLevel.ts";
import { make, type Fields } from "./LogRecord.ts";
import { console as consoleSink, type Sink } from "./Sink.ts";
import type { Filter } from "./Filter.ts";

/** Per-instance settings. Each call to create has its own threshold and annotations. */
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
 * Use child("name") to append a category and with(fields) to bind context.
 * Filtering happens before formatting.
 * @param settings - A destination, minimum level (Info by default) and shared context.
 * @returns Independent logging methods. Each severity method accepts a message,
 *   optional annotations and an optional cause. Per-call annotations override
 *   child and parent values. Use isEnabled before computing expensive messages.
 * @example
 * ```ts
 * const app = Logger.create({ minimumLevel: "Warn" });
 * app.warn("slow request", { durationMs: 250 });
 * ```
 * @category construction
 */
export function create(settings: Settings = {}) {
  const { minimumLevel = "Info", filter } = settings;
  const sinks = settings.sinks?.slice() ?? [consoleSink()];
  const inherited = { minimumLevel, sinks, filter };
  const category = Object.freeze([...(settings.category ?? [])]);
  const context = { ...settings.annotations };
  const enabled = (level: Severity) => isEnabled(level, minimumLevel);
  function log(logLevel: Severity, message: unknown, annotations?: Fields, cause?: unknown) {
    if (!sinks.length || !enabled(logLevel)) return;
    const record = make({ category, logLevel, message, cause, annotations: { ...context, ...annotations } });
    guard("Logger.create", () => {
      if (filter && !filter(record)) return;
      for (const sink of sinks) sink(record);
    });
  }
  const emit = (level: Severity) => (message: unknown, annotations?: Fields, cause?: unknown) =>
    log(level, message, annotations, cause);
  const withFields = (annotations: Fields) =>
    create({ ...inherited, category, annotations: { ...context, ...annotations } });
  return {
    log, isEnabled: enabled,
    trace: emit("Trace"), debug: emit("Debug"), info: emit("Info"),
    warn: emit("Warn"), error: emit("Error"), fatal: emit("Fatal"),
    with: withFields,
    child: (name: string) =>
      create({ ...inherited, category: [...category, name], annotations: context }),
  };
}

/** An application logger with severity methods and contextual children. */
export type Logger = ReturnType<typeof create>;
