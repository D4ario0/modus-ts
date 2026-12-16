/**
 * Read, write and delete values by string key with optional expiry. Extend {@link KeyValueStore}
 * to adapt a backend (Redis, Cloudflare KV, LocalStorage) or to expose it under a
 * library's interface. {@link MemoryKeyValueStore} is the in-process reference adapter.
 *
 * Adapter methods return plain promises and may reject. `cacheAside` and `TypedCache`
 * convert those rejections into typed `Result` failures. TTLs are in seconds.
 *
 * @example
 * ```ts
 * import { KeyValueStore, MemoryKeyValueStore } from "@modus.ts/persistence";
 *
 * class SecondaryStorage extends KeyValueStore<string> {
 *   #inner = new MemoryKeyValueStore<string>();
 *   get(key: string) { return this.#inner.get(key); }
 *   set(key: string, value: string, ttl?: number) { return this.#inner.set(key, value, ttl); }
 *   delete(key: string) { return this.#inner.delete(key); }
 * }
 * const storage = new SecondaryStorage();
 * await storage.set("session:1", "ada", 60);
 * await storage.get("session:1"); // "ada"
 * ```
 * @module
 */

/**
 * Base class for key-value adapters. Subclasses implement `get`, `set` and `delete`.
 * Add backend-specific operations (atomic counters, `GETDEL`) on the subclass.
 *
 * @category construction
 */
export abstract class KeyValueStore<Value = unknown> {
  /** Resolve the stored value, or `undefined` when the key is missing or expired. */
  abstract get(key: string): Promise<Value | undefined>;

  /**
   * Store a value, replacing any previous one.
   *
   * @param ttlSeconds - Expire after this many seconds. Omit to keep the entry until deleted.
   */
  abstract set(key: string, value: Value, ttlSeconds?: number): Promise<void>;

  /** Remove the key. Deleting a missing key succeeds. */
  abstract delete(key: string): Promise<void>;
}

/**
 * Options for {@link MemoryKeyValueStore}.
 * @category configuration
 */
export interface MemoryKeyValueStoreOptions {
  /** Wall clock in milliseconds. Defaults to `Date.now`. */
  readonly now?: () => number;
}

/**
 * In-process store for tests and single-instance defaults. Expired entries are dropped
 * on read. Values are stored by reference, not copied.
 *
 * @category construction
 */
export class MemoryKeyValueStore<Value = unknown> extends KeyValueStore<Value> {
  readonly #entries = new Map<string, { value: Value; expiresAt: number }>();
  readonly #now: () => number;

  constructor(options: MemoryKeyValueStoreOptions = {}) {
    super();
    this.#now = options.now ?? Date.now;
  }

  async get(key: string): Promise<Value | undefined> {
    const entry = this.#entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.#now()) {
      this.#entries.delete(key);
      return undefined;
    }
    return entry.value;
  }

  async set(key: string, value: Value, ttlSeconds?: number): Promise<void> {
    const expiresAt = ttlSeconds === undefined ? Infinity : this.#now() + ttlSeconds * 1000;
    this.#entries.set(key, { value, expiresAt });
  }

  async delete(key: string): Promise<void> {
    this.#entries.delete(key);
  }
}
