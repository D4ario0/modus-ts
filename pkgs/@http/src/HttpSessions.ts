// Deferred HttpSessions prototype. Revisit if a persistence package provides
// a shared KeyValueStore. The local Store below only illustrates the operations
// this helper would need. Keep cookie handling in the framework adapter.
//
// Draft for HttpError.ts
// /** A storage or cookie operation failed. The field name excludes the session identifier. */
// export class SessionStoreError extends TaggedError("SessionStoreError")<{
//   operation: "read" | "save" | "delete";
//   key: string;
//   message: string;
//   cause: unknown;
// }> {}
//
// Draft for HttpSessions.ts
// /**
//  * Request-scoped, schema-checked browser state. The cookie holds a UUID and
//  * each field has its own storage entry and expiry. Use for temporary state
//  * such as draft pointers. This does not authenticate a user.
//  *
//  * @module
//  */
// import { Result, isPanic } from "modus.ts/result";
// import { parseAsync, type StandardSchemaV1, type SchemaError } from "modus.ts/Schema";
// import type { CookieJar } from "./Cookies.ts";
// import { SessionStoreError } from "./HttpError.ts";
//
// export { SessionStoreError };
//
// /** A store of decoded values. Missing or expired entries return null. */
// export interface Store {
//   get(key: string): Promise<unknown>;
//   set(key: string, value: unknown, options: { expirationTtl: number }): Promise<void>;
//   delete(key: string): Promise<void>;
// }
//
// export type Schemas = Readonly<Record<string, StandardSchemaV1>>;
//
// export interface Options<S extends Schemas> {
//   readonly cookies: Pick<CookieJar, "get" | "set">;
//   readonly kv: Store;
//   readonly schemas: S;
//   readonly config: {
//     readonly cookie: string;
//     /** Lifetime in seconds for each saved field and the browser cookie. */
//     readonly ttl: number;
//     /** Defaults to true. */
//     readonly secure?: boolean;
//   };
// }
//
// export interface Session<S extends Schemas> {
//   /** Missing, expired or incompatible values read as null. */
//   read<K extends keyof S & string>(key: K): Promise<Result<StandardSchemaV1.InferOutput<S[K]> | null, SessionStoreError>>;
//   /** Validate and store the schema input so transforms can run on later reads. */
//   save<K extends keyof S & string>(key: K, value: StandardSchemaV1.InferInput<S[NoInfer<K>]>): Promise<Result<void, SessionStoreError | SchemaError>>;
//   /** Remove a single field, preserving the cookie and sibling fields. */
//   delete<K extends keyof S & string>(key: K): Promise<Result<void, SessionStoreError>>;
// }
//
// const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
//
// function failure(operation: SessionStoreError["operation"], key: string) {
//   return (cause: unknown) => {
//     if (isPanic(cause)) throw cause;
//     return new SessionStoreError({ operation, key, cause, message: `Session ${operation} failed for field ${key}` });
//   };
// }
//
// /**
//  * Create once per request. Concurrent first writes share an ID even when
//  * the framework only exposes incoming cookies. A successful write refreshes
//  * the cookie and the saved field, leaving other fields' expiries unchanged.
//  */
// export function create<const S extends Schemas>({ cookies, kv, schemas, config }: Options<S>): Session<S> {
//   const { cookie, ttl, secure = true } = config;
//   if (!Number.isSafeInteger(ttl) || ttl <= 0) throw new RangeError("Session ttl must be positive whole seconds");
//   if (!cookie) throw new TypeError("Session cookie name is required");
//
//   let id: string | undefined;
//   function sessionId() {
//     if (id !== undefined) return id;
//     const incoming = cookies.get(cookie);
//     if (incoming && uuid.test(incoming)) id = incoming;
//     return id;
//   }
//   const storageKey = (field: string, sid: string) => `session:${encodeURIComponent(field)}:${sid}`;
//
//   return {
//     async read(key) {
//       const stored = await Result.tryPromise({
//         try: async () => {
//           const sid = sessionId();
//           return sid ? kv.get(storageKey(key, sid)) : null;
//         },
//         catch: failure("read", key),
//       });
//       if (stored.isErr()) return Result.err(stored.error);
//       if (stored.value == null) return Result.ok(null);
//       const parsed = await parseAsync(schemas[key], stored.value);
//       return Result.ok(parsed.isOk() ? parsed.value : null);
//     },
//     async save(key, value) {
//       const parsed = await parseAsync(schemas[key], value);
//       if (parsed.isErr()) return Result.err(parsed.error);
//       return Result.tryPromise({
//         try: async () => {
//           const sid = sessionId() ?? (id = crypto.randomUUID());
//           await kv.set(storageKey(key, sid), value, { expirationTtl: ttl });
//           cookies.set(cookie, sid, { path: "/", maxAge: ttl, httpOnly: true, secure, sameSite: "lax" });
//         },
//         catch: failure("save", key),
//       });
//     },
//     async delete(key) {
//       return Result.tryPromise({
//         try: async () => {
//           const sid = sessionId();
//           if (sid) await kv.delete(storageKey(key, sid));
//         },
//         catch: failure("delete", key),
//       });
//     },
//   };
// }
