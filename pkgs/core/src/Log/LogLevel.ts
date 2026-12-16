/**
 * Ordered logging levels, from most to least severe: `Fatal`, `Error`, `Warn`, `Info`, `Debug`,
 * `Trace`. A message has one of these six severities.
 *
 * `All` and `None` are not severities. They exist only as thresholds: `All` lets everything
 * through and `None` lets nothing through.
 *
 * A message is emitted when its severity is at or above the minimum, so a minimum of `Info`
 * shows `Info`, `Warn`, `Error` and `Fatal`.
 *
 * @example
 * ```ts
 * import { LogLevel } from "modus.ts/Log";
 *
 * LogLevel.isEnabled("Debug", "Info");     // false: Debug is below the minimum
 * LogLevel.isEnabled("Error", "Info");     // true
 * LogLevel.isGreaterThan("Warn")("Error"); // true: Error is more severe than Warn
 * const levels: LogLevel.LogLevel[] = ["Info", "Fatal", "Debug"];
 * levels.sort(LogLevel.Order); // ["Debug", "Info", "Fatal"]
 * ```
 * @module
 */

/**
 * Every level name, from the `All` threshold down to `None`, in the reference API's order. Note this is not sorted by severity. Use {@link Order} for that.
 *
 * @example
 * ```ts
 * LogLevel.values; // ["All", "Fatal", "Error", "Warn", "Info", "Debug", "Trace", "None"]
 * ```
 *
 * @category inspection
 */
export const values = /* @__PURE__ */ Object.freeze(["All", "Fatal", "Error", "Warn", "Info", "Debug", "Trace", "None"] as const);

/**
 * A minimum logging threshold, including the two boundary levels.
 *
 * @category types
 */
export type LogLevel = typeof values[number];
/**
 * Levels accepted on individual messages.
 *
 * @category types
 */
export type Severity = Exclude<LogLevel, "All" | "None">;

const ordinals: Record<LogLevel, number> = /* @__PURE__ */ (() => ({
  All: Number.MIN_SAFE_INTEGER, Trace: 0, Debug: 10000, Info: 20000,
  Warn: 30000, Error: 40000, Fatal: 50000, None: Number.MAX_SAFE_INTEGER,
}))();

/**
 * Recognize a case-sensitive threshold name, including All and None.
 *
 * @example
 * ```ts
 * LogLevel.isLogLevel("Info"); // true
 * LogLevel.isLogLevel("info"); // false: names are case-sensitive
 * ```
 *
 * @category inspection
 */
export const isLogLevel = (v: unknown): v is LogLevel => typeof v === "string" && Object.hasOwn(ordinals, v);

/**
 * Recognize a level that can be attached to a message.
 *
 * @example
 * ```ts
 * LogLevel.isSeverity("Info"); // true
 * LogLevel.isSeverity("None"); // false: a threshold, not a severity
 * ```
 *
 * @category inspection
 */
export const isSeverity = (v: unknown): v is Severity => isLogLevel(v) && v !== "All" && v !== "None";

/**
 * Return the numeric sort key for a level. These ordinals are for comparison.
 *
 * @example
 * ```ts
 * LogLevel.getOrdinal("Info") < LogLevel.getOrdinal("Warn"); // true
 * ```
 *
 * @category comparison
 */
export const getOrdinal = (v: LogLevel): number => ordinals[v];

/**
 * Ascending severity comparator suitable for Array.sort.
 *
 * @example
 * ```ts
 * ["Warn", "Trace", "Fatal"].sort(LogLevel.Order); // ["Trace", "Warn", "Fatal"]
 * ```
 *
 * @category comparison
 */
export const Order = (v: LogLevel, other: LogLevel): -1 | 0 | 1 =>
  v === other ? 0 : ordinals[v] < ordinals[other] ? -1 : 1;

/**
 * Test exact equality of two level names.
 *
 * @example
 * ```ts
 * LogLevel.Equivalence("Info", "Info"); // true
 * ```
 *
 * @category comparison
 */
export const Equivalence = (v: LogLevel, other: LogLevel): boolean => v === other;

function comparison(test: (order: number) => boolean) {
  function compare(other: LogLevel): (v: LogLevel) => boolean;
  function compare(v: LogLevel, other: LogLevel): boolean;
  function compare(a: LogLevel, b?: LogLevel) {
    return b === undefined ? (v: LogLevel) => test(Order(v, a)) : test(Order(a, b));
  }
  return compare;
}

/**
 * Test `v > other`, with `Fatal` greatest. With one argument, supply the right operand first and get a predicate back.
 *
 * @example
 * ```ts
 * LogLevel.isGreaterThan("Error", "Warn");             // true
 * const severe = LogLevel.isGreaterThan("Warn");        // curried: right operand first
 * ["Info", "Error"].filter(severe);                     // ["Error"]
 * ```
 *
 * @category comparison
 */
export const isGreaterThan = /* @__PURE__ */ comparison(n => n > 0);
/**
 * Test v >= other. With one argument, supply the right operand first.
 *
 * @example
 * ```ts
 * LogLevel.isGreaterThanOrEqualTo("Warn", "Warn"); // true
 * ```
 *
 * @category comparison
 */
export const isGreaterThanOrEqualTo = /* @__PURE__ */ comparison(n => n >= 0);
/**
 * Test v < other. With one argument, supply the right operand first.
 *
 * @example
 * ```ts
 * LogLevel.isLessThan("Debug", "Info"); // true
 * ```
 *
 * @category comparison
 */
export const isLessThan = /* @__PURE__ */ comparison(n => n < 0);
/**
 * Test v <= other. With one argument, supply the right operand first.
 *
 * @example
 * ```ts
 * LogLevel.isLessThanOrEqualTo("Info", "Info"); // true
 * ```
 *
 * @category comparison
 */
export const isLessThanOrEqualTo = /* @__PURE__ */ comparison(n => n <= 0);

/**
 * Check a message against a minimum threshold.
 * @param level - Message severity.
 * @param minimum - Inclusive lower bound. Defaults to Info.
 * @returns True for every severity at All and false for every severity at None.
 * @example
 * ```ts
 * LogLevel.isEnabled("Warn", "Error"); // false
 * ```
 * @category filtering
 */
export const isEnabled = (level: Severity, minimum: LogLevel = "Info"): boolean =>
  ordinals[level] >= ordinals[minimum];
