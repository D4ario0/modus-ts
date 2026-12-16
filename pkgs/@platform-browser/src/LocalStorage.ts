/**
 * Read, validate and write JSON in browser storage with a synchronous schema per key.
 * Creating a store is safe during server rendering. Only store operations access storage.
 *
 * @example
 * ```ts
 * import { LocalStorage } from "@modus.ts/browser";
 * import * as z from "zod";
 *
 * const prefs = LocalStorage.make({
 *   theme: z.enum(["light", "dark"]),
 *   zoom: z.number().positive(),
 * }, { prefix: "prefs:" });
 * const saved = prefs.set("theme", "dark");
 * if (!saved.ok) console.error(saved.error);
 * ```
 * @module
 */
import { Result, TaggedError } from "modus.ts/Result";
import * as Schema from "modus.ts/Schema";
import type { StandardSchemaV1 } from "modus.ts/Schema";
import * as Json from "modus.ts/Json";

type Backend = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Settings for {@link make}. */
export interface Options {
  /** Prepended verbatim to each key. Defaults to the empty string. */
  readonly prefix?: string;
  /** Defaults to globalThis.localStorage. Supply an alternative for tests. */
  readonly storage?: Backend;
}

/**
 * A browser storage operation failed, for example due to quota or access restrictions.
 * @category errors
 */
export class StorageError extends /* @__PURE__ */ TaggedError("LocalStorage.StorageError")<{
  operation: "get" | "set" | "has" | "remove";
  key: string;
  cause: unknown;
  message: string;
}> {}

/**
 * Every failure a store operation can return.
 * @category errors
 */
export type Error = StorageError | Json.JsonError | Schema.SchemaError | Schema.AsyncSchemaError | Schema.ValidatorError;

type Schemas = Record<string, StandardSchemaV1>;
type Key<S> = Extract<keyof S, string>;
// Keep key and value correlated even when the caller has a union of keys.
type Write<S extends Schemas> = {
  [K in Key<S>]: [key: K, value: StandardSchemaV1.InferInput<S[K]>]
}[Key<S>];

/** The typed handle returned by {@link make}. Every method returns a `Result`. */
export interface Store<S extends Schemas> {
  /** Decode and validate on every read. Missing keys give Ok(undefined). */
  get<K extends Key<S>>(key: K): Result<StandardSchemaV1.InferOutput<S[K]> | undefined, Error>;
  /** Validate the JSON representation before replacing any previous value. */
  set(...args: Write<S>): Result<void, Error>;
  /** Check presence without decoding, including malformed entries. */
  has(key: Key<S>): Result<boolean, StorageError>;
  /** Removing a missing key succeeds. */
  remove(key: Key<S>): Result<void, StorageError>;
}

/**
 * Bind keys to synchronous schemas. Writes persist the JSON input, including
 * any extra fields. Reads return the schema output, so transforms need not
 * accept their own output as input.
 *
 * @param options - A key `prefix` and an alternative `storage` (defaults to `localStorage`).
 * @returns A store whose `get` returns `Ok(undefined)` for missing keys. Check `Error` for JSON, schema or storage failures.
 * @example
 * ```ts
 * import * as z from "zod";
 * const prefs = LocalStorage.make({ theme: z.enum(["light", "dark"]) }, { prefix: "app:" });
 * const theme = prefs.get("theme"); // reads "app:theme"
 * if (theme.ok) console.log(theme.value ?? "light");
 * ```
 * @category construction
 */
export function make<const S extends Schemas>(
  schemas: S, { prefix = "", storage }: Options = {},
): Store<S> {
  const access = <T>(
    operation: StorageError["operation"], key: string, run: (target: Backend, name: string) => T,
  ): Result<T, StorageError> =>
    Result.try(() => run(storage ?? globalThis.localStorage, prefix + key), cause => new StorageError({
      operation, key: prefix + key, cause, message: `Local storage operation ${operation} failed for ${prefix + key}`,
    }));

  return {
    get: key => access("get", key, (target, name) => target.getItem(name))
      .flatMap(raw => raw === null ? Result.ok(undefined) : Json.decode(schemas[key], raw)) as ReturnType<Store<S>["get"]>,
    set: (key, value) => Json.stringify(value).flatMap(raw =>
      Json.decode(schemas[key], raw).flatMap(() => access("set", key, (target, name) => target.setItem(name, raw)))) as Result<void, Error>,
    has(key) {
      return access("has", key, (target, name) => target.getItem(name) !== null);
    },
    remove(key) {
      return access("remove", key, (target, name) => target.removeItem(name));
    },
  };
}
