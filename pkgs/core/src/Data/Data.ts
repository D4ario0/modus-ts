/**
 * Define readonly data classes, tagged variants and native errors with typed payloads.
 * Data classes compare by prototype and enumerable fields. Nested values remain shared.
 *
 * @example
 * ```ts
 * import { Data } from "modus.ts";
 *
 * class User extends Data.Class<{ id: number }> {}
 * new User({ id: 7 }).id; // 7
 * ```
 * @module
 */
export { Class } from "./Class.ts";
export { TaggedClass, type TaggedClassConstructor } from "./TaggedClass.ts";
export { DataError as Error } from "../Errors/Error.ts";
export { TaggedError } from "../Errors/TaggedError.ts";
