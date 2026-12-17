/**
 * In-process adapter for {@link KeyValueStore.make}, for tests and single-instance defaults.
 * It provides every optional callback, so the resulting store has `take` and `setIfAbsent`.
 *
 * @example
 * ```ts
 * import { KeyValueStore, MemoryAdapter } from "@modus.ts/persistence";
 *
 * const store = KeyValueStore.make("Sessions", MemoryAdapter());
 * await store.set("a", "1", 10);
 * ```
 * @module
 */
import type { KeyValueStoreArgs } from "./KeyValueStore.ts";

/**
 * Options for {@link MemoryAdapter}.
 * @category configuration
 */
export interface MemoryAdapterOptions {
  /** Wall clock in milliseconds. Defaults to `Date.now`. */
  readonly now?: () => number;
}

/**
 * Create an adapter backed by a `Map`. Expired entries are dropped when read or listed.
 * Each call returns an independent store.
 *
 * @category construction
 */
export function MemoryAdapter(options: MemoryAdapterOptions = {}): Required<KeyValueStoreArgs> {
  const now = options.now ?? Date.now;
  const entries = new Map<string, { value: string; expiresAt: number }>();

  const live = (key: string) => {
    const entry = entries.get(key);
    if (entry && entry.expiresAt <= now()) entries.delete(key);
    return entries.get(key);
  };
  const put = (key: string, value: string, ttl?: number) => {
    entries.set(key, { value, expiresAt: ttl === undefined ? Infinity : now() + ttl * 1000 });
  };

  return {
    get: async key => live(key)?.value ?? null,
    set: async (key, value, ttl) => put(key, value, ttl),
    delete: async key => void entries.delete(key),
    listKeys: async () => [...entries.keys()].filter(key => live(key)),
    take: async key => {
      const value = live(key)?.value ?? null;
      entries.delete(key);
      return value;
    },
    setIfAbsent: async (key, value, ttl) => {
      if (live(key)) return false;
      put(key, value, ttl);
      return true;
    },
  };
}
