/**
 * Construct and manipulate dates, times, durations and instants with the standard Temporal API.
 * Use `DateTime` to parse input into a `Result` instead of catching Temporal exceptions.
 *
 * @example
 * ```ts
 * import { Temporal } from "modus.ts";
 *
 * Temporal.PlainDate.from("2024-02-28").add({ days: 1 }).toString(); // "2024-02-29"
 * ```
 * @module
 */
export { Temporal } from "../internal/temporal/temporal-polyfill/full/index.js";
