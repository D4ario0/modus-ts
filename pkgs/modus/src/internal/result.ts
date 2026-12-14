/**
 * The seam to the Result implementation. Everything in this library imports `Result` and
 * `TaggedError` from here, never from the package directly, so the implementation (currently
 * `better-result`) can be replaced or vendored in one place. The root `index.ts` re-exports the
 * public parts: `Result`, `TaggedError`, `Panic`, `isPanic`.
 *
 * @module
 */

export { Result, TaggedError, Panic, isPanic, panic, matchError, matchErrorPartial } from "better-result";
export type { StandardSchemaV1 } from "better-result";
