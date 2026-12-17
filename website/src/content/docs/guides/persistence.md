---
title: Caching and storage ports
description: Implement key-value, blob and rate-limit adapters, build typed keys and cache loaders with cache-aside.
---

`@modus.ts/persistence` defines interfaces for storage backends and caching helpers that work with any of them.

```sh
pnpm add modus.ts @modus.ts/persistence
```

## Write an adapter

`KeyValueStore.make(tag, callbacks)` builds a store from callbacks. `get`, `set`, `delete` and `listKeys` are required. `take` (read and remove) and `setIfAbsent` are optional, and the store has those methods only when you pass them, so calling an operation your adapter lacks is a compile error. Values are strings and TTLs are whole seconds. Callbacks return plain promises; the store turns rejections into `Result` failures, and a missing key is a `NotPresentError`.

```ts
import { KeyValueStore } from "@modus.ts/persistence";

const sessions = KeyValueStore.make("SessionsKV", {
  get: key => kv.get(key),
  set: async (key, value, ttl) => {
    await kv.put(key, value, ttl === undefined ? {} : { expirationTtl: ttl });
  },
  delete: key => kv.delete(key),
  listKeys: async () => (await kv.list()).keys.map(entry => entry.name),
});
```

Pass a schema to `get` or `take` to validate the stored string: `await sessions.get("k", schema)`.

`BlobStorage.make(tag, callbacks)` follows the same pattern. `put`, `get`, `head` and `delete` are required; `list` and `putIfAbsent` are optional and appear on the store only when you pass them. A missing object is a `NotPresentError`, and `store.exists(key)` checks a key without fetching its body. `list` returns entries with `key`, `size` and `uploadedAt` only; call `head` for content type and metadata. Pass `delimiter: "/"` to get folder-style `prefixes`, and page with `cursor` until it is absent.

An adapter that can sign requests may also pass `uploadUrl` and `downloadUrl`. The store then has `uploadUrl(key, { expiresIn, contentType? })` and `downloadUrl(key, { expiresIn })`, which return a `BlobSignedRequest` a client can send with plain `fetch` and no credentials. `expiresIn` is a positive whole number of seconds, and R2 and S3 allow up to 7 days. Treat the URL as a bearer token. A signed `contentType` makes the server reject an upload that sends a different `content-type`. The R2 Workers binding cannot sign, so an adapter over it leaves these out and the store has no such methods. Sign through the S3 API with `aws4fetch` instead.

`MemoryAdapter`, `MemoryBlobAdapter` and `MemoryRateLimitAdapter` cover tests and single-process servers.

## Rate limit a key

`RateLimiter.make(tag, { limit, windowSeconds, allow })` asks your `allow(key, cost)` callback whether a call may proceed. `limiter.allow(key, { cost })` returns a `Result` holding `true` or `false`. `cost` is a positive whole number, and a denied call must consume nothing. `limit` and `windowSeconds` are readable on the limiter for headers and messages. Cloudflare's rate limiting binding is configured in Wrangler (`period` is 10 or 60 seconds) and enforces that itself, so its adapter passes the same numbers for display and ignores them.

```ts
import { RateLimiter } from "@modus.ts/persistence";

const search = RateLimiter.make("Search", {
  limit: 100,
  windowSeconds: 60,
  allow: async (key, cost) => (await env.SEARCH_LIMITER.limit({ key, delta: cost })).success,
});
const allowed = await search.allow(`user:${userId}`, { cost: 10 });
if (allowed.ok && !allowed.value) return new Response("Rate limit exceeded", { status: 429 });
```

The binding's counts are approximate and local to each Cloudflare location. For one strict limit across locations, back `allow` with a Durable Object instead.

## Cache a loader

`defineKey` builds a key family with a value type and default TTL. Each segment is percent-encoded, so `"a:b"` cannot collide with `["a", "b"]`. `cacheAside` returns the cached value or runs the loader and stores its result. Values are JSON-encoded by default; pass `codec` to change that. A `NotPresentError` from the store counts as a miss.

```ts
import { cacheAside, defineKey, KeyValueStore, MemoryAdapter } from "@modus.ts/persistence";

const profile = defineKey<[userId: string], { name: string }>({ namespace: "user", name: "profile", ttlSeconds: 300 });
const store = KeyValueStore.make("Profiles", MemoryAdapter());

const result = await cacheAside(store, profile("42"), async () => ({ name: "Ada" }));
if (result.ok) console.log(result.value.name); // "Ada"
else console.error(result.error._tag); // "Persistence.CacheStoreError" or "Persistence.CacheLoadError"
```

Concurrent misses each run the loader. Pass a shared `SingleFlight` to coalesce them within one process. A failed write still returns the loaded value and calls `observer.onSetError`.

## Keep dates

JSON stores dates as ISO strings. Cache `Temporal.Instant` values and let a schema parse them back with `schemaCodec`. Only fields the schema marks as instants are parsed, and an entry that fails the schema reloads as a miss.

```ts
import { DateTime, Temporal } from "modus.ts";
import { cacheAside, KeyValueStore, MemoryAdapter, schemaCodec } from "@modus.ts/persistence";
import * as v from "valibot";

const Instant = v.pipe(v.string(), v.transform(iso => DateTime.parseInstant(iso).getOrThrow()));
const codec = schemaCodec(v.object({ lastSeen: Instant }));

const seen = await cacheAside(KeyValueStore.make("Seen", MemoryAdapter()), "user:seen:42", async () => ({ lastSeen: Temporal.Now.instant() }), { codec });
if (seen.ok) console.log(seen.value.lastSeen.toString());
```

## Type a whole slice

Declare every key family once with `KeySpec`. `TupleKeyring` maps `namespace:name` groups to TTLs; omit a group for backends that keep entries until deleted. An unknown group fails to compile, and `TypedCache` checks each loader against its key's value type.

```ts
import { Temporal } from "modus.ts";
import { KeyValueStore, MemoryAdapter, TupleKeyring, TypedCache, type KeySpec } from "@modus.ts/persistence";

type Specs =
  | KeySpec<["user", "profile", id: string], { name: string }>
  | KeySpec<["user", "seen", id: string], Temporal.Instant>;

const keys = new TupleKeyring<Specs>({ "user:profile": 300, "user:seen": 60 });
const cache = new TypedCache<Specs>({ store: KeyValueStore.make("Cache", MemoryAdapter()), keys });
await cache.get(["user", "seen", "42"], async () => Temporal.Now.instant());
await cache.invalidate(["user", "seen", "42"]);
```
