/**
 * Structured logging built from three small pieces:
 *
 * 1. **Formatters** turn an entry into data or text: `formatJson`, `formatLogFmt`, `formatSimple`,
 *    `formatStructured`.
 * 2. **Destinations** write it somewhere: `consoleJson`, `consoleLogFmt`, `consoleStructured`,
 *    `consolePretty`, or your own with {@link make}. {@link batched} delivers in groups, and
 *    {@link combine} sends one entry to several destinations.
 * 3. **`create`** gives you `info`, `warn` and the other severity methods. It filters by level
 *    before any formatting happens and keeps annotations such as `service` and `requestId`.
 *
 * Instances share nothing. Each `create` call has its own threshold, destination and context,
 * and a `child` inherits them without changing its parent. Formatters do not redact secrets, so log
 * only fields you are willing to store. For file output on Node see `@modus.ts/platform-node`.
 *
 * @example
 * ```ts
 * import { Logger } from "modus.ts";
 *
 * const app = Logger.create({
 *   logger: Logger.consoleJson,
 *   minimumLevel: "Info",
 *   annotations: { service: "billing" },
 * });
 * const request = app.child("invoices").with({ requestId: "r1" });
 *
 * request.info("invoice saved", { rows: 4 });
 * request.debug("not shown: below Info");
 * if (request.isEnabled("Debug")) request.debug(expensiveDump());
 * ```
 * @module
 */
import { Result } from "../internal/result.ts";
import { guard, guardAsync } from "../internal/guard.ts";
import { isEnabled, type LogLevel, type Severity } from "./LogLevel.ts";

type Fields = Readonly<Record<string, unknown>>;

/** One entry. Spans contain elapsed milliseconds keyed by label. */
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

/** A synchronous transformation or output destination for log entries. */
export interface Logger<in Message = unknown, out Output = void> {
  readonly log: (options: Options<Message>) => Output;
}

/**
 * Construct a logger without changing global configuration.
 * @param log - Synchronous handler invoked once per entry. Throws become Panics.
 * @returns A logger preserving the callback's output type.
 * @example
 * ```ts
 * const message = Logger.make(entry => entry.message);
 * message.log({ logLevel: "Info", message: "saved" }); // "saved"
 * ```
 * @category construction
 */
export function make<M = unknown, O = unknown>(log: (options: Options<M>) => O): Logger<M, O> {
  return { log: entry => guard("Logger.log", () => log(entry)) };
}

/**
 * Transform the output of a logger. Also accepts the transformation first for reuse.
 * @param logger - Source destination or formatter.
 * @param transform - Synchronous function applied to the output.
 * @returns A logger with the same input and transformed output.
 * @example
 * ```ts
 * const lengths = Logger.map(Logger.formatJson, line => line.length);
 * ```
 * @category composition
 */
export function map<M, A, B>(logger: Logger<M, A>, transform: (value: A) => B): Logger<M, B>;
export function map<A, B>(transform: (value: A) => B): <M>(logger: Logger<M, A>) => Logger<M, B>;
export function map<M, A, B>(first: Logger<M, A> | ((value: A) => B), transform?: (value: A) => B) {
  if (typeof first === "function") return <T>(logger: Logger<T, A>) => map(logger, first);
  return make((entry: Options<M>) => transform!(first.log(entry)));
}

/**
 * Send each entry to all destinations, in order. All destinations see the same timestamp.
 *
 * @example
 * ```ts
 * const both = Logger.combine(Logger.consoleLogFmt, Logger.consoleJson);
 * Logger.create({ logger: both }).info("sent twice");
 * ```
 */
export function combine<M>(...destinations: readonly Logger<M, unknown>[]): Logger<M, void> {
  return make(entry => {
    const event = entry.date ? entry : { ...entry, date: new Date() };
    for (const logger of destinations) logger.log(event);
  });
}

// Copy data properties only. Avoid invoking accessors or toJSON on logged objects.
function snapshot(value: unknown, path = new WeakSet<object>(), depth = 0): unknown {
  if (typeof value === "bigint" || typeof value === "symbol" || typeof value === "function") return String(value);
  if (typeof value === "number" && !Number.isFinite(value)) return String(value);
  if (value === undefined) return "undefined";
  if (value === null || typeof value !== "object") return value;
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
 * Logger.formatStructured.log({ logLevel: "Info", message: "saved", annotations: { rows: 4 } });
 * // { timestamp: "2026-…", level: "INFO", message: "saved", cause: undefined, annotations: { rows: 4 }, spans: {} }
 * ```
 */
export const formatStructured = make((entry: Options) => ({
  timestamp: (entry.date ?? new Date()).toISOString(),
  level: entry.logLevel.toUpperCase(),
  ...(entry.category?.length ? { category: [...entry.category] } : {}),
  message: snapshot(entry.message),
  cause: entry.cause === undefined ? undefined : snapshot(entry.cause),
  annotations: snapshot(entry.annotations ?? {}) as Record<string, unknown>,
  spans: { ...entry.spans },
}));

/**
 * Format a single JSON line without a trailing newline.
 * @example
 * ```ts
 * const line = Logger.formatJson.log({ message: { count: 2n }, logLevel: "Info" });
 * JSON.parse(line).message.count; // "2"
 * ```
 * @category formatting
 */
export const formatJson = map(formatStructured, entry => JSON.stringify(entry));

function fields(entry: Options, compact: boolean) {
  const data = formatStructured.log(entry);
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
 * Logger.formatLogFmt.log({ logLevel: "Warn", message: "slow request", annotations: { ms: 250 } });
 * // timestamp=2026-… level=WARN message="slow request" annotation.ms=250
 * ```
 */
export const formatLogFmt = make((entry: Options) => fields(entry, true));
/**
 * Format labeled text for people reading logs. Like logfmt, except that object values are written as bare JSON instead of a quoted string.
 *
 * @example
 * ```ts
 * Logger.formatSimple.log({ logLevel: "Info", message: "saved", annotations: { rows: 4 } });
 * ```
 */
export const formatSimple = make((entry: Options) => fields(entry, false));

/** Console methods needed for severity routing. A test double may supply only log. */
export type OutputConsole = Pick<Console, "log"> & Partial<Pick<Console, "error" | "warn" | "info" | "debug" | "trace">>;

/**
 * Write a logger's output with `console.log`, or with the `target` you pass (handy in tests).
 *
 * @example
 * ```ts
 * const out = Logger.withConsoleLog(Logger.formatJson, myConsole); // writes with myConsole.log
 * ```
 */
export const withConsoleLog = <M, O>(logger: Logger<M, O>, target: Pick<Console, "log"> = console) =>
  map(logger, output => target.log(output));

/**
 * Write a logger's output with `console.error`, or with the `target` you pass.
 *
 * @example
 * ```ts
 * const errors = Logger.withConsoleError(Logger.formatLogFmt); // writes with console.error
 * ```
 */
export const withConsoleError = <M, O>(logger: Logger<M, O>, target: Pick<Console, "error"> = console) =>
  map(logger, output => target.error(output));

const methods = { Trace: "trace", Debug: "debug", Info: "info", Warn: "warn", Error: "error", Fatal: "error" } as const;

/**
 * Route by severity: `trace`, `debug`, `info` and `warn` go to the console method of the same name, and `Error` and `Fatal` go to `console.error`. A missing method falls back to `console.log`.
 *
 * @example
 * ```ts
 * const out = Logger.withLeveledConsole(Logger.formatSimple);
 * // Info -> console.info, Warn -> console.warn, Error and Fatal -> console.error
 * ```
 */
export const withLeveledConsole = <M, O>(logger: Logger<M, O>, target: OutputConsole = console) =>
  make((entry: Options<M>) => {
    const write = target[methods[entry.logLevel]] ?? target.log;
    write.call(target, logger.log(entry));
  });

/**
 * Forward structured entries to a tracing adapter. The application owns the active span.
 * @param record - Callback receiving the timestamp, severity, message and context.
 * @returns A destination that can be combined with console or file output.
 * @example
 * ```ts
 * const events: string[] = [];
 * const trace = Logger.tracerLogger(event => { events.push(event.level); });
 * Logger.create({ logger: trace }).warn("retry");
 * events[0]; // "WARN"
 * ```
 * @category output
 */
export const tracerLogger = (record: (entry: ReturnType<typeof formatStructured.log>) => void) =>
  map(formatStructured, record);

/**
 * Console destination writing logfmt lines.
 *
 * @example
 * ```ts
 * Logger.create({ logger: Logger.consoleLogFmt }).info("ready");
 * ```
 */
export const consoleLogFmt = withConsoleLog(formatLogFmt);
/**
 * Console destination writing the structured record as an object. In a browser, devtools can expand it.
 *
 * @example
 * ```ts
 * Logger.create({ logger: Logger.consoleStructured }).info("ready"); // logs an inspectable object
 * ```
 */
export const consoleStructured = withConsoleLog(formatStructured);
/**
 * Console destination writing one JSON object per line, ready for log collectors.
 *
 * @example
 * ```ts
 * Logger.create({ logger: Logger.consoleJson }).info("ready"); // {"timestamp":"…","level":"INFO","message":"ready",…}
 * ```
 */
export const consoleJson = withConsoleLog(formatJson);

/** Presentation settings for human-readable output. */
export interface PrettyOptions {
  readonly console?: OutputConsole;
  readonly mode?: "browser" | "tty" | "auto";
  /** Auto uses terminal detection in the Node adapter and plain text elsewhere. */
  readonly colors?: boolean | "auto";
  readonly formatDate?: (date: Date) => string;
}

const colors = { Trace: 90, Debug: 36, Info: 32, Warn: 33, Error: 31, Fatal: 35 } as const;

/**
 * Print a timestamp, severity, message and any additional context.
 * @param options - Output destination, display mode, colors and optional timestamp formatter.
 * @returns A severity-routed logger. Browser mode preserves inspectable objects.
 * @example
 * ```ts
 * const output = Logger.consolePretty({ colors: false });
 * output.log({ message: "done", logLevel: "Info" });
 * ```
 * @category output
 */
export function consolePretty(options: PrettyOptions = {}): Logger {
  const target = options.console ?? console;
  const browser = options.mode === "browser" || ((!options.mode || options.mode === "auto") && typeof window !== "undefined");
  const color = options.colors === true;
  return make(entry => {
    const date = entry.date ?? new Date();
    const time = options.formatDate ? options.formatDate(date) : date.toISOString();
    const level = entry.logLevel.toUpperCase();
    const write = target[methods[entry.logLevel]] ?? target.log;
    const category = entry.category?.length ? " [" + entry.category.join(".") + "]" : "";
    const args = [entry.message];
    if (entry.cause !== undefined) args.push(entry.cause);
    if (entry.annotations && Object.keys(entry.annotations).length) args.push(entry.annotations);
    if (entry.spans && Object.keys(entry.spans).length) args.push(entry.spans);
    if (browser) {
      write.call(target, `${time} [${level}]${category}`, ...args);
    } else {
      const label = color ? `\x1b[${colors[entry.logLevel]}m${level}\x1b[0m` : level;
      write.call(target, `${time} [${label}]${category} ${args.map(arg => display(snapshot(arg))).join(" ")}`);
    }
  });
}

/**
 * Force browser output. The message and context are passed to the console as live objects, not text.
 *
 * @example
 * ```ts
 * Logger.create({ logger: Logger.consolePrettyBrowser() }).info("ready", { user: 1 }); // objects stay inspectable
 * ```
 */
export const consolePrettyBrowser = (options?: PrettyOptions) => consolePretty({ ...options, mode: "browser" });
/**
 * Force text output, with ANSI colors when `colors: true`.
 *
 * @example
 * ```ts
 * Logger.create({ logger: Logger.consolePrettyTty({ colors: true }) }).warn("careful"); // coloured WARN
 * ```
 */
export const consolePrettyTty = (options?: PrettyOptions) => consolePretty({ ...options, mode: "tty" });
/**
 * The destination `create` uses when you give none: pretty output, in a browser style when `window` exists and plain text otherwise. Colors are off unless you ask for them.
 *
 * @example
 * ```ts
 * Logger.defaultLogger.log({ logLevel: "Info", message: "hello" });
 * ```
 */
export const defaultLogger = consolePretty();

/** Per-instance settings. Each call to create has its own threshold and annotations. */
export interface Settings {
  /** Initial category path, for example ["billing", "invoices"]. */
  readonly category?: readonly string[];
  /** Output destination. Defaults to pretty console output. */
  readonly logger?: Logger<unknown, void>;
  /** Inclusive minimum severity. Defaults to Info. */
  readonly minimumLevel?: LogLevel;
  /** Context fields, such as service and request identifiers. */
  readonly annotations?: Fields;
}

/**
 * Use child("name") to append a category and with(fields) to bind context.
 * child(fields) remains equivalent to with(fields). Filtering happens before formatting.
 * @param settings - A destination, minimum level (Info by default) and shared context.
 * @returns Independent logging methods. Each severity method accepts a message,
 *   optional annotations and an optional cause. Per-call annotations override
 *   child and parent values. Use isEnabled before computing expensive messages.
 * @example
 * ```ts
 * const app = Logger.create({ logger: Logger.consoleJson, minimumLevel: "Warn" });
 * app.warn("slow request", { durationMs: 250 });
 * ```
 * @category construction
 */
export function create(settings: Settings = {}) {
  const { logger = defaultLogger, minimumLevel = "Info" } = settings;
  const category = Object.freeze([...(settings.category ?? [])]);
  const context = { ...settings.annotations };
  const enabled = (level: Severity) => isEnabled(level, minimumLevel);
  function log(logLevel: Severity, message: unknown, annotations?: Fields, cause?: unknown) {
    if (enabled(logLevel)) logger.log({
      ...(category.length ? { category } : {}),
      logLevel, message, date: new Date(), cause, annotations: { ...context, ...annotations },
    });
  }
  const emit = (level: Severity) => (message: unknown, annotations?: Fields, cause?: unknown) =>
    log(level, message, annotations, cause);
  const withFields = (annotations: Fields) =>
    create({ logger, minimumLevel, category, annotations: { ...context, ...annotations } });
  return {
    log, isEnabled: enabled,
    trace: emit("Trace"), debug: emit("Debug"), info: emit("Info"),
    warn: emit("Warn"), error: emit("Error"), fatal: emit("Fatal"),
    with: withFields,
    child: (nameOrFields: string | Fields) => typeof nameOrFields === "string"
      ? create({ logger, minimumLevel, category: [...category, nameOrFields], annotations: context })
      : withFields(nameOrFields),
  };
}

/** A destination with explicit completion. Call close before exiting. */
export interface Batched<M, E> extends Logger<M, void> {
  /** Deliver all messages queued before this call, in order. */
  flush(): Promise<Result<void, E>>;
  /** Stop accepting entries, cancel the timer and drain pending work. Safe to call twice. */
  close(): Promise<Result<void, E>>;
}

/** Settings for ordered delivery. Return an Err from flush for recoverable write failures. */
export interface BatchOptions<O, E = never> {
  /** Milliseconds from the first pending entry to the next flush. Defaults to 1000. */
  readonly window?: number;
  /** May deliver synchronously or asynchronously. Thrown defects become Panics. */
  readonly flush: (messages: O[]) => void | Result<void, E> | Promise<void | Result<void, E>>;
}

/**
 * Format each entry immediately and deliver batches serially. A failed delivery
 * stops subsequent writes. The next flush or close reports the original failure.
 *
 * @param logger - Formatter to run on each entry.
 * @param options - Time window in milliseconds and delivery callback.
 * @returns A logger with explicit flush and close methods.
 * @throws RangeError for invalid timer durations. Logging after close is a defect.
 * @example
 * ```ts
 * const lines: string[] = [];
 * const batch = Logger.batched(Logger.formatJson, { flush: values => { lines.push(...values); } });
 * batch.log({ logLevel: "Info", message: "saved" });
 * await batch.close();
 * lines.length; // 1
 * ```
 * @category output
 */
export function batched<M, O, E = never>(logger: Logger<M, O>, options: BatchOptions<O, E>): Batched<M, E> {
  const window = options.window ?? 1000;
  if (!Number.isInteger(window) || window < 0 || window > 2147483647)
    throw new RangeError("Expected a non-negative 32-bit timer duration");
  let pending: O[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  let chain: Promise<Result<void, E>> = Promise.resolve(Result.ok(undefined));

  function flush() {
    clearTimeout(timer);
    timer = undefined;
    if (!pending.length) return chain;
    const batch = pending;
    pending = [];
    chain = chain.then(async previous => {
      if (previous.isErr()) return previous;
      const result = await guardAsync("Logger.batched flush", () => options.flush(batch));
      return result ?? Result.ok(undefined);
    });
    return chain;
  }

  const destination = make((entry: Options<M>) => {
    if (closed) throw new Error("Cannot write to a closed logger");
    pending.push(logger.log(entry));
    if (timer === undefined) {
      // Keep the original rejected promise available to flush/close without an unhandled rejection.
      timer = setTimeout(() => { void flush().catch(() => {}); }, window);
    }
  });
  return Object.assign(destination, {
    flush,
    close() { closed = true; return flush(); },
  });
}
