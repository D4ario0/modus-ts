/** Store values in a bounded least-recently-used cache. Entries can expire after a
 * configured TTL, and concurrent requests for the same key can share a loader.
 * Use `get`, `set`, `invalidate` and `clear` to manage cached values.
 *
 * @example
 * ```ts
 * const cache = Cache.make<string, number>({ capacity: 100, ttl: 60_000 });
 * Cache.set(cache, "answer", 42);
 * Cache.get(cache, "answer"); // 42
 * ```
 * @module
 */
import * as Num from "./num/index.ts";
import { guard, guardAsync } from "./internal/guard.ts";
import { Result } from "./internal/result.ts";

/** Cache configuration. TTL is measured in milliseconds from insertion. */
export interface Options {
  readonly capacity: number;
  readonly ttl?: number;
  readonly clock?: () => number;
}
/** An opaque cache. */
declare const brand: unique symbol;
export interface Cache<K, V, E = never> {
  readonly capacity: number;
  readonly ttl?: number;
  readonly [brand]: (key: K, value: V, error: E) => [K, V, E];
}
type Entry<V> = { value: V; expires: number };
class State<K, V, E> implements Cache<K, V, E> {
  declare readonly [brand]: (key: K, value: V, error: E) => [K, V, E];
  readonly capacity: number;
  readonly ttl?: number;
  readonly clock: () => number;
  readonly entries = new Map<K, Entry<V>>();
  readonly pending = new Map<K, Promise<Result<V, E>>>();
  constructor(options: Options) {
    if (!Num.isSafeInteger(options.capacity) || options.capacity < 0)
      throw new RangeError("capacity must be a non-negative safe integer");
    if (options.ttl !== undefined && (!Num.isFinite(options.ttl) || options.ttl < 0))
      throw new RangeError("ttl must be finite and non-negative");
    this.capacity = options.capacity;
    this.ttl = options.ttl;
    this.clock = options.clock ?? Date.now;
  }
  lookup(key: K): Entry<V> | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (this.ttl !== undefined && entry.expires <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry;
  }
  purgeExpired(now: number) {
    for (const [key, entry] of this.entries) {
      if (entry.expires <= now) this.entries.delete(key);
    }
  }
  now() {
    return guard("Cache clock", this.clock);
  }
}
const state = <K, V, E>(cache: Cache<K, V, E>) => cache as State<K, V, E>;
/** Create a cache with a maximum number of entries. */
export const make = <K, V, E = never>(options: Options): Cache<K, V, E> => new State(options);
/** Read a value and mark it as most recently used. Returns undefined on a miss. */
export function get<K, V, E>(cache: Cache<K, V, E>, key: K): V | undefined {
  return state(cache).lookup(key)?.value;
}
/** Store a value, replacing any pending load and evicting the least recently used entry. */
export function set<K, V, E>(cache: Cache<K, V, E>, key: K, value: V): void {
  const c = state(cache);
  c.pending.delete(key);
  c.entries.delete(key);
  if (!c.capacity) return;
  const now = c.ttl === undefined ? 0 : c.now();
  if (c.ttl !== undefined && c.entries.size >= c.capacity) {
    c.purgeExpired(now);
  }
  c.entries.set(key, { value, expires: c.ttl === undefined ? Infinity : now + c.ttl });
  if (c.entries.size > c.capacity) c.entries.delete(c.entries.keys().next().value!);
}
/** Remove a key and prevent any in-flight load from storing its result. */
export function invalidate<K, V, E>(cache: Cache<K, V, E>, key: K): boolean {
  const c = state(cache);
  const pending = c.pending.delete(key);
  return c.entries.delete(key) || pending;
}
/** Remove all entries and prevent in-flight loads from repopulating the cache. */
export function clear<K, V, E>(cache: Cache<K, V, E>): void {
  const c = state(cache);
  c.entries.clear();
  c.pending.clear();
}
/** Count live entries, removing expired entries first. */
export function size<K, V, E>(cache: Cache<K, V, E>): number {
  const c = state(cache);
  if (c.ttl !== undefined) c.purgeExpired(c.now());
  return c.entries.size;
}
/** Return a cached value or share a same-key load. Failed results are never cached. */
export async function getOrLoad<K, V, E>(
  cache: Cache<K, V, E>,
  key: K,
  load: (key: K) => Result<V, E> | Promise<Result<V, E>>,
): Promise<Result<V, E>> {
  const c = state(cache);
  const entry = c.lookup(key);
  if (entry) return Result.ok(entry.value);
  const existing = c.pending.get(key);
  if (existing) return existing;
  const promise = Promise.resolve().then(() => guardAsync("Cache.getOrLoad loader", () => load(key)));
  c.pending.set(key, promise);
  try {
    const result = await promise;
    if (c.pending.get(key) === promise && result.isOk()) set(cache, key, result.value);
    return result;
  } finally {
    if (c.pending.get(key) === promise) c.pending.delete(key);
  }
}
