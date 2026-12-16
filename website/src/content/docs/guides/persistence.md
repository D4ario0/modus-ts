---
title: Caching and storage ports
description: Implement key-value, blob and rate-limit adapters, build typed keys and cache loaders with cache-aside.
---

`@modus.ts/persistence` defines interfaces for storage backends and caching helpers that work with any of them.

```sh
pnpm add modus.ts @modus.ts/persistence
```

## Write an adapter

Implement `KeyValueStore` with `get`, `set` and `delete`. TTLs are in seconds. Adapter methods return plain promises; the caching helpers turn rejections into typed errors. Add backend-specific operations such as atomic counters on your adapter.

```ts
import type { KeyValueStore } from "@modus.ts/persistence";

class KvStore implements KeyValueStore<string> {
  constructor(private readonly kv: KVNamespace) {}
  async get(key: string) { return (await this.kv.get(key)) ?? undefined; }
  async set(key: string, value: string, ttlSeconds?: number) {
    await this.kv.put(key, value, ttlSeconds === undefined ? {} : { expirationTtl: ttlSeconds });
  }
  async delete(key: string) { await this.kv.delete(key); }
}
```

`BlobStorage` and `RateLimiter` follow the same pattern. Use `exists(storage, key)` to check for a blob without fetching its body. `MemoryKeyValueStore`, `MemoryBlobStorage` and `MemoryRateLimiter` cover tests and single-process servers.

## Cache a loader

`defineKey` builds a key family with a value type and default TTL. Each segment is percent-encoded, so `"a:b"` cannot collide with `["a", "b"]`. `cacheAside` returns the cached value or runs the loader and stores its result.

```ts
import { cacheAside, defineKey, jsonCodec, MemoryKeyValueStore } from "@modus.ts/persistence";

const profile = defineKey<[userId: string], { name: string }>({ namespace: "user", name: "profile", ttlSeconds: 300 });
const store = new MemoryKeyValueStore<string>();

const result = await cacheAside(store, profile("42"), async () => ({ name: "Ada" }), { codec: jsonCodec });
if (result.ok) console.log(result.value.name); // "Ada"
else console.error(result.error._tag); // "Persistence.CacheStoreError" or "Persistence.CacheLoadError"
```

Concurrent misses each run the loader. Pass a shared `SingleFlight` to coalesce them within one process. A failed write still returns the loaded value and calls `observer.onSetError`.

## Keep dates

JSON stores dates as ISO strings. Cache `Temporal.Instant` values and let a schema parse them back with `schemaCodec`. Only fields the schema marks as instants are parsed, and an entry that fails the schema reloads as a miss.

```ts
import { DateTime, Temporal } from "modus.ts";
import { cacheAside, MemoryKeyValueStore, schemaCodec } from "@modus.ts/persistence";
import * as v from "valibot";

const Instant = v.pipe(v.string(), v.transform(iso => DateTime.parseInstant(iso).getOrThrow()));
const codec = schemaCodec(v.object({ lastSeen: Instant }));

const seen = await cacheAside(new MemoryKeyValueStore<string>(), "user:seen:42", async () => ({ lastSeen: Temporal.Now.instant() }), { codec });
if (seen.ok) console.log(seen.value.lastSeen.toString());
```

## Type a whole slice

Declare every key family once with `KeySpec`. `TupleKeyring` maps `namespace:name` groups to TTLs; omit a group for backends that keep entries until deleted. An unknown group fails to compile, and `TypedCache` checks each loader against its key's value type.

```ts
import { Temporal } from "modus.ts";
import { MemoryKeyValueStore, TupleKeyring, TypedCache, type KeySpec } from "@modus.ts/persistence";

type Specs =
  | KeySpec<["user", "profile", id: string], { name: string }>
  | KeySpec<["user", "seen", id: string], Temporal.Instant>;

const keys = new TupleKeyring<Specs>({ "user:profile": 300, "user:seen": 60 });
const cache = new TypedCache<Specs>({ store: new MemoryKeyValueStore(), keys });
await cache.get(["user", "seen", "42"], async () => Temporal.Now.instant());
await cache.invalidate(["user", "seen", "42"]);
```
