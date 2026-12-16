/**
 * Cache a declared slice of keys with per-group TTLs. {@link TypedCache} pairs a
 * {@link KeyValueStore} with a `TupleKeyring`, so each tuple's value type and TTL come
 * from one `KeySpec` union. Named to avoid clashing with core's in-process `Cache`.
 *
 * @example
 * ```ts
 * import { Temporal } from "modus.ts";
 * import { MemoryKeyValueStore, TupleKeyring, TypedCache, type KeySpec } from "@modus.ts/persistence";
 *
 * type Specs = KeySpec<["user", "seen", userId: string], Temporal.Instant>;
 * const cache = new TypedCache<Specs>({
 *   store: new MemoryKeyValueStore(),
 *   keys: new TupleKeyring<Specs>({ "user:seen": 60 }),
 * });
 * const seen = await cache.get(["user", "seen", "42"], async () => Temporal.Now.instant());
 * if (seen.ok) console.log(seen.value.toString());
 * ```
 * @module
 */
import type { AsyncResult } from "modus.ts/Result";
import { Result } from "modus.ts/Result";
import type { AnyKeySpec, SpecValue, TupleKeyring } from "../Key/Key.ts";
import { CacheStoreError, type CacheLoadError } from "../PersistenceError.ts";
import { cacheAside, type CacheObserver, type SingleFlight } from "./CacheAside.ts";
import type { CacheCodec } from "./CacheCodec.ts";
import type { KeyValueStore } from "./KeyValueStore.ts";

/**
 * Options for {@link TypedCache}.
 * @category configuration
 */
export interface TypedCacheOptions<Specs extends AnyKeySpec> {
  readonly store: KeyValueStore<any>;
  readonly keys: TupleKeyring<Specs>;
  /** One codec for every value in the slice. Defaults to pass-through. */
  readonly codec?: CacheCodec<any, any>;
  readonly observer?: CacheObserver;
  readonly singleFlight?: SingleFlight;
}

/**
 * Typed cache-aside access to one slice of keys.
 * @category construction
 */
export class TypedCache<Specs extends AnyKeySpec> {
  readonly #options: TypedCacheOptions<Specs>;

  constructor(options: TypedCacheOptions<Specs>) {
    this.#options = options;
  }

  /** Read through the cache with the group TTL. See `cacheAside` for failure handling. */
  get<const Tuple extends Specs["tuple"]>(
    tuple: Tuple,
    load: () => Promise<SpecValue<Specs, Tuple>>,
  ): AsyncResult<SpecValue<Specs, Tuple>, CacheStoreError | CacheLoadError> {
    const { store, keys, ...options } = this.#options;
    return cacheAside(store, keys.key(tuple), load, options);
  }

  /** Remove the cached entry so the next `get` reloads it. */
  invalidate(tuple: Specs["tuple"]): AsyncResult<void, CacheStoreError> {
    const { key } = this.#options.keys.key(tuple);
    return Result.try(
      () => this.#options.store.delete(key),
      cause => new CacheStoreError({ operation: "delete", key, message: "Cache delete failed", cause }),
    );
  }
}
