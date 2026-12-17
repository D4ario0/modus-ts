/**
 * Storage ports and caching primitives that compose over them.
 *
 * - {@link KeyValueStore} reads and writes string values by key with TTLs over injected adapter callbacks. {@link MemoryAdapter} keeps them in process.
 * - {@link BlobStorage} stores binary objects with metadata over injected adapter callbacks. {@link MemoryBlobAdapter} keeps them in process.
 * - {@link RateLimiter} asks an injected callback whether a key may proceed. {@link MemoryRateLimitAdapter} uses fixed windows.
 * - {@link defineKey} and {@link TupleKeyring} build typed, escaped tuple keys.
 * - {@link cacheAside} and {@link TypedCache} read through a store with pluggable codecs.
 * - {@link isPersistenceError} identifies failures from this package.
 *
 * @example
 * ```ts
 * import { cacheAside, defineKey, KeyValueStore, MemoryAdapter } from "@modus.ts/persistence";
 *
 * const greeting = defineKey<[lang: string], string>({ namespace: "i18n", name: "greeting", ttlSeconds: 60 });
 * const result = await cacheAside(KeyValueStore.make("I18n", MemoryAdapter()), greeting("en"), async () => "Hello");
 * if (result.ok) console.log(result.value); // "Hello"
 * ```
 * @module
 */
export * from "./PersistenceError.ts";
export * from "./KeyValueStore/KeyValueStore.ts";
export * from "./KeyValueStore/MemoryAdapter.ts";
export * from "./KeyValueStore/CacheCodec.ts";
export * from "./KeyValueStore/CacheAside.ts";
export * from "./KeyValueStore/TypedCache.ts";
export * from "./Key/Key.ts";
export * from "./BlobStorage/BlobStorage.ts";
export * from "./BlobStorage/MemoryBlobAdapter.ts";
export * from "./RateLimit/RateLimiter.ts";
export * from "./RateLimit/MemoryRateLimitAdapter.ts";
