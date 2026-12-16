/**
 * Keep request-scoped, schema-checked browser state in a `KeyValueStore` from
 * `@modus.ts/persistence`. The cookie holds a UUID and each field has its own entry
 * and expiry. Use for temporary state such as draft pointers. This does not
 * authenticate a user. Cookie parsing and serialization stay in the framework adapter.
 *
 * @example
 * ```ts
 * import * as HttpSessions from "@modus.ts/http/HttpSessions";
 * import { MemoryKeyValueStore } from "@modus.ts/persistence";
 * import * as v from "valibot";
 *
 * const created = HttpSessions.create({
 *   cookies, // the framework's request cookie jar
 *   store: new MemoryKeyValueStore(),
 *   schemas: { draft: v.object({ id: v.number() }) },
 *   config: { cookie: "sid", ttl: 900 },
 * });
 * if (created.ok) {
 *   const saved = await created.value.save("draft", { id: 1 });
 *   if (!saved.ok) console.error(saved.error._tag);
 * }
 * ```
 * @module
 */
import { Result, TaggedError, isPanic } from "modus.ts/Result";
import { parseAsync, type SchemaError, type StandardSchemaV1, type ValidatorError } from "modus.ts/Schema";
import type { KeyValueStore } from "@modus.ts/persistence/KeyValueStore";
import { serializeKey } from "@modus.ts/persistence/Key";
import type { CookieJar } from "./Cookies.ts";
import { SessionStoreError } from "./HttpError.ts";

export { SessionStoreError };

/**
 * The session configuration is unusable. `field` names the offending option.
 * @category errors
 */
export class SessionConfigError extends /* @__PURE__ */ TaggedError("HttpSessions.ConfigError")<{
  field: "ttl" | "cookie";
  message: string;
}> {}

/**
 * Field names mapped to the schema each stored value must satisfy.
 * @category types
 */
export type Schemas = Readonly<Record<string, StandardSchemaV1>>;

/**
 * Options for {@link create}.
 * @category configuration
 */
export interface Options<S extends Schemas> {
  readonly cookies: Pick<CookieJar, "get" | "set">;
  /** Receives schema inputs as-is. Use a JSON-encoding adapter for string-only backends. */
  readonly store: KeyValueStore<any>;
  readonly schemas: S;
  readonly config: {
    readonly cookie: string;
    /** Lifetime in seconds for each saved field and the browser cookie. */
    readonly ttl: number;
    /** Defaults to true. */
    readonly secure?: boolean;
  };
}

/**
 * Per-request access to session fields.
 * @category types
 */
export interface Session<S extends Schemas> {
  /** Missing, expired or schema-incompatible values read as `null`. */
  read<K extends keyof S & string>(
    key: K,
  ): Promise<Result<StandardSchemaV1.InferOutput<S[K]> | null, SessionStoreError>>;
  /**
   * Validate and store the schema input, so transforms run again on later reads.
   * Starts a session and sets the cookie when none exists.
   */
  save<K extends keyof S & string>(
    key: K,
    value: StandardSchemaV1.InferInput<S[NoInfer<K>]>,
  ): Promise<Result<void, SessionStoreError | SchemaError | ValidatorError>>;
  /** Remove one field, keeping the cookie and sibling fields. */
  delete<K extends keyof S & string>(key: K): Promise<Result<void, SessionStoreError>>;
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function failure(operation: SessionStoreError["operation"], key: string) {
  return (cause: unknown) => {
    if (isPanic(cause)) throw cause;
    return new SessionStoreError({ operation, key, cause, message: `Session ${operation} failed for field ${key}` });
  };
}

/**
 * Create once per request. Malformed incoming IDs are ignored and never reach the store.
 * Concurrent first writes share one ID even when the framework only exposes incoming
 * cookies. A successful save refreshes the cookie and that field's expiry only.
 * Entries are stored under `session:<field>:<id>` with each segment percent-encoded.
 *
 * @returns The session, or `SessionConfigError` when `config.ttl` is not a positive safe integer
 *   in seconds or `config.cookie` is empty.
 * @category construction
 */
export function create<const S extends Schemas>(
  { cookies, store, schemas, config }: Options<S>,
): Result<Session<S>, SessionConfigError> {
  const { cookie, ttl, secure = true } = config;
  if (!Number.isSafeInteger(ttl) || ttl <= 0) {
    return Result.error(new SessionConfigError({ field: "ttl", message: "Session ttl must be positive whole seconds" }));
  }
  if (!cookie) {
    return Result.error(new SessionConfigError({ field: "cookie", message: "Session cookie name is required" }));
  }

  let id: string | undefined;
  const sessionId = () => {
    if (id !== undefined) return id;
    const incoming = cookies.get(cookie);
    if (incoming && uuid.test(incoming)) id = incoming;
    return id;
  };
  const storageKey = (field: string, sid: string) => serializeKey(["session", field, sid]);

  return Result.ok({
    async read(key) {
      const stored = await Result.try(async (): Promise<unknown> => {
        const sid = sessionId();
        return sid ? store.get(storageKey(key, sid)) : undefined;
      }, failure("read", key));
      if (!stored.ok) return stored;
      type Value = StandardSchemaV1.InferOutput<S[typeof key]> | null;
      if (stored.value == null) return Result.ok(null) as Result<Value, never>;
      const parsed = await parseAsync(schemas[key]!, stored.value);
      // Result.ok cannot narrow a value that depends on an unresolved generic.
      return Result.ok(parsed.ok ? parsed.value : null) as Result<Value, never>;
    },
    async save(key, value) {
      const parsed = await parseAsync(schemas[key]!, value);
      if (!parsed.ok) return parsed;
      return Result.try(async () => {
        const sid = sessionId() ?? (id = crypto.randomUUID());
        await store.set(storageKey(key, sid), value, ttl);
        cookies.set(cookie, sid, { path: "/", maxAge: ttl, httpOnly: true, secure, sameSite: "lax" });
      }, failure("save", key));
    },
    async delete(key) {
      return Result.try(async () => {
        const sid = sessionId();
        if (sid) await store.delete(storageKey(key, sid));
      }, failure("delete", key));
    },
  }) as Result<Session<S>, SessionConfigError>;
}
