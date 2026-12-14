/**
 * Synchronous JSON storage keyed by Standard Schemas. Creating a store is safe
 * during server rendering. Browser storage is accessed only inside operations.
 *
 * @example
 * ```ts
 * import { LocalStorage } from "@modus.ts/platform-browser";
 * import * as z from "zod";
 *
 * const prefs = LocalStorage.make({
 *   theme: z.enum(["light", "dark"]),
 *   zoom: z.number().positive(),
 * }, { prefix: "prefs:" });
 * prefs.set("theme", "dark");
 * prefs.get("zoom"); // Result<number | undefined, ...>
 * ```
 * @module
 */
import { Json, Result, TaggedError, type Schema, type StandardSchemaV1 } from "modus.ts";

type Backend = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Settings for {@link make}. */
export interface Options {
  /** Prepended verbatim to each key. Defaults to the empty string. */
  readonly prefix?: string;
  /** Defaults to globalThis.localStorage. Supply an alternative for tests. */
  readonly storage?: Backend;
}

/** A browser storage operation failed, for example due to quota or access restrictions. */
export class StorageError extends TaggedError("LocalStorage.StorageError")<{
  operation: "get" | "set" | "has" | "remove";
  key: string;
  cause: unknown;
  message: string;
}> {}

/** Every failure a store operation can return. */
export type Error = StorageError | Json.JsonError | Schema.SchemaError | Schema.AsyncSchemaError;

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
 * @param schemas - One synchronous Standard Schema per key. Only these keys can be used.
 * @param options - A key `prefix` and an alternative `storage` (defaults to `localStorage`).
 * @example
 * ```ts
 * const prefs = LocalStorage.make({ theme: z.enum(["light", "dark"]) }, { prefix: "app:" });
 * prefs.set("theme", "dark"); // stored under "app:theme"
 * prefs.get("theme");         // Ok("dark")
 * ```
 */
export function make<const S extends Schemas>(
  schemas: S, { prefix = "", storage }: Options = {},
): Store<S> {
  function access<T>(
    operation: StorageError["operation"], key: string, run: (target: Backend, name: string) => T,
  ): Result<T, StorageError> {
    const name = prefix + key;
    try {
      return Result.ok(run(storage ?? globalThis.localStorage, name));
    } catch (cause) {
      return Result.err(new StorageError({
        operation, key: name, cause, message: `Local storage operation ${operation} failed for ${name}`,
      }));
    }
  }

  return {
    get(key) {
      const raw = access("get", key, (target, name) => target.getItem(name));
      if (raw.isErr()) return Result.err(raw.error);
      return raw.value === null ? Result.ok(undefined) : Json.decode(schemas[key], raw.value);
    },
    set(key, value) {
      const raw = Json.stringify(value);
      if (raw.isErr()) return Result.err(raw.error);
      const checked = Json.decode(schemas[key], raw.value);
      if (checked.isErr()) return Result.err(checked.error);
      return access("set", key, (target, name) => target.setItem(name, raw.value));
    },
    has(key) {
      return access("has", key, (target, name) => target.getItem(name) !== null);
    },
    remove(key) {
      return access("remove", key, (target, name) => target.removeItem(name));
    },
  };
}
