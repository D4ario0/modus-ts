/**
 * Storage ports and caching primitives that compose over them.
 *
 * - {@link KeyValueStore} reads and writes values by key with TTLs. {@link MemoryKeyValueStore} keeps them in process.
 * - {@link BlobStorage} stores binary objects with metadata. {@link MemoryBlobStorage} keeps them in process.
 * - {@link RateLimiter} checks per-key quotas. {@link MemoryRateLimiter} uses fixed windows.
 * - {@link defineKey} and {@link TupleKeyring} build typed, escaped tuple keys.
 * - {@link cacheAside} and {@link TypedCache} read through a store with pluggable codecs.
 * - {@link isPersistenceError} identifies failures from this package.
 *
 * @example
 * ```ts
 * import { cacheAside, defineKey, MemoryKeyValueStore } from "@modus.ts/persistence";
 *
 * const greeting = defineKey<[lang: string], string>({ namespace: "i18n", name: "greeting", ttlSeconds: 60 });
 * const result = await cacheAside(new MemoryKeyValueStore(), greeting("en"), async () => "Hello");
 * if (result.ok) console.log(result.value); // "Hello"
 * ```
 * @module
 */
export * from "./PersistenceError.ts";
export * from "./KeyValueStore/KeyValueStore.ts";
export * from "./KeyValueStore/CacheCodec.ts";
export * from "./KeyValueStore/CacheAside.ts";
export * from "./KeyValueStore/TypedCache.ts";
export * from "./Key/Key.ts";
export * from "./BlobStorage/BlobStorage.ts";
export * from "./RateLimit/RateLimiter.ts";
