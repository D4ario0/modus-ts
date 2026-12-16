import { test } from "node:test";
import { DateTime, Temporal } from "modus.ts";
import * as v from "valibot";
import assert from "node:assert/strict";
import {
  CacheLoadError,
  CacheStoreError,
  DuplicateKeyError,
  KeyRegistry,
  type KeyValueStore,
  exists,
  MemoryBlobStorage,
  MemoryKeyValueStore,
  MemoryRateLimiter,
  SingleFlight,
  TupleKeyring,
  TypedCache,
  cacheAside,
  defineKey,
  jsonCodec,
  schemaCodec,
  parseKey,
  serializeKey,
  type KeySpec,
} from "@modus.ts/persistence";

class BetterAuthSecondaryStorage implements KeyValueStore<string> {
  readonly #map = new Map<string, string>();
  async get(key: string) {
    return this.#map.get(key);
  }
  async set(key: string, value: string) {
    this.#map.set(key, value);
  }
  async delete(key: string) {
    this.#map.delete(key);
  }
}

test("an adapter implementing get/set/delete works with cacheAside", async () => {
  const store = new BetterAuthSecondaryStorage();
  const first = await cacheAside(store, "k", async () => "v", { codec: jsonCodec });
  assert.equal(first.ok && first.value, "v");
  assert.equal(await store.get("k"), '"v"');
  await store.delete("k");
  assert.equal(await store.get("k"), undefined);
});

test("MemoryKeyValueStore expires entries by TTL", async () => {
  let now = 0;
  const store = new MemoryKeyValueStore<number>({ now: () => now });
  await store.set("a", 1, 10);
  now = 9_999;
  assert.equal(await store.get("a"), 1);
  now = 10_000;
  assert.equal(await store.get("a"), undefined);
});

test("tuple keys escape each segment", () => {
  assert.equal(serializeKey(["ns", "name", "a:b"]), "ns:name:a%3Ab");
  assert.notEqual(serializeKey(["ns", "name", "a:b"]), serializeKey(["ns", "name", "a", "b"]));
  assert.equal(serializeKey(["ns", "name", "a/b"]), "ns:name:a%2Fb");
  assert.equal(serializeKey(["ns", "name", ""]), "ns:name:");
  assert.notEqual(serializeKey(["ns", "name", ""]), serializeKey(["ns", "name"]));
  assert.equal(serializeKey(["ns", "name", "", ""]), "ns:name::");
  assert.deepEqual(parseKey(serializeKey(["n:s", "x", "a:b", "", "%"])), ["n:s", "x", "a:b", "", "%"]);

  const user = defineKey<[id: string], { name: string }>({ namespace: "user", name: "profile", ttlSeconds: 30 });
  assert.equal(user.template, "user:profile");
  assert.equal(user.name, "profile");
  assert.deepEqual(user("1:2"), { key: "user:profile:1%3A2", tuple: ["user", "profile", "1:2"], ttlSeconds: 30 });
});

test("cacheAside miss then hit, forwarding TTL and observer calls", async () => {
  const ttls: (number | undefined)[] = [];
  class Spy extends MemoryKeyValueStore {
    override async set(key: string, value: unknown, ttl?: number) {
      ttls.push(ttl);
      return super.set(key, value, ttl);
    }
  }
  const store = new Spy();
  const events: string[] = [];
  const observer = {
    onHit: (k: string) => events.push(`hit:${k}`),
    onMiss: (k: string, reason: string) => events.push(`miss:${k}:${reason}`),
    onSet: (k: string, ttl?: number) => events.push(`set:${k}:${ttl}`),
  };
  const key = defineKey<[string], number>({ namespace: "n", name: "v", ttlSeconds: 60 })("1");
  let loads = 0;
  const load = async () => ++loads;

  assert.deepEqual(await cacheAside(store, key, load, { observer }), (await cacheAside(store, key, load)));
  const hit = await cacheAside(store, key, load, { observer });
  assert.equal(hit.ok && hit.value, 1);
  assert.equal(loads, 1);
  assert.deepEqual(events, ["miss:n:v:1:absent", "set:n:v:1:60", "hit:n:v:1"]);

  await cacheAside(store, "raw", load, { ttlSeconds: 5 });
  assert.deepEqual(ttls, [60, 5]);
});

test("cacheAside reports typed store and loader failures", async () => {
  class Broken extends MemoryKeyValueStore {
    override async get(): Promise<never> {
      throw new Error("down");
    }
  }
  const read = await cacheAside(new Broken(), "k", async () => 1);
  assert.ok(!read.ok && read.error instanceof CacheStoreError && read.error.operation === "get");

  const loaded = await cacheAside(new MemoryKeyValueStore(), "k", async () => {
    throw new Error("nope");
  });
  assert.ok(!loaded.ok && loaded.error instanceof CacheLoadError);
});

test("cacheAside returns the value when the write fails", async () => {
  class ReadOnly extends MemoryKeyValueStore {
    override async set(): Promise<void> {
      throw new Error("read only");
    }
  }
  const errors: CacheStoreError[] = [];
  const result = await cacheAside(new ReadOnly(), "k", async () => 7, { observer: { onSetError: e => errors.push(e) } });
  assert.equal(result.ok && result.value, 7);
  assert.equal(errors[0]?.operation, "set");
});

test("SingleFlight coalesces concurrent misses", async () => {
  const store = new MemoryKeyValueStore();
  const singleFlight = new SingleFlight();
  let loads = 0;
  const load = async () => {
    loads++;
    await new Promise(r => setTimeout(r, 5));
    return "v";
  };
  const results = await Promise.all([1, 2, 3].map(() => cacheAside(store, "k", load, { singleFlight })));
  assert.equal(loads, 1);
  assert.ok(results.every(r => r.ok && r.value === "v"));
});

const Instant = v.pipe(v.string(), v.transform(iso => DateTime.parseInstant(iso).getOrThrow()));

test("schemaCodec revives Temporal instants and leaves other ISO strings alone", async () => {
  const codec = schemaCodec(v.object({ at: Instant, label: v.string() }));
  const store = new MemoryKeyValueStore<string>();
  const value = { at: Temporal.Instant.from("2024-01-02T03:04:05Z"), label: "2024-01-02T03:04:05Z" };
  await cacheAside(store, "k", async () => value, { codec });
  assert.equal(await store.get("k"), '{"at":"2024-01-02T03:04:05Z","label":"2024-01-02T03:04:05Z"}');
  const hit = await cacheAside(store, "k", async () => assert.fail("should hit"), { codec });
  assert.ok(hit.ok);
  assert.ok(hit.value.at instanceof Temporal.Instant);
  assert.ok(hit.value.at.equals(value.at));
  assert.equal(hit.value.label, value.label);

  // jsonCodec does not revive.
  const plain = jsonCodec.decode(jsonCodec.encode(value));
  assert.ok(plain.ok && typeof plain.value.at === "string");
});

test("entries that fail the schema or JSON parsing reload as misses", async () => {
  const store = new MemoryKeyValueStore<string>();
  await store.set("stale", JSON.stringify({ at: "not a date" }));
  await store.set("broken", "{");
  const codec = schemaCodec(v.object({ at: Instant }));
  const reasons: string[] = [];
  const observer = { onMiss: (_: string, reason: string) => reasons.push(reason) };
  const fresh = { at: Temporal.Instant.fromEpochMilliseconds(0) };
  for (const key of ["stale", "broken"]) {
    const result = await cacheAside(store, key, async () => fresh, { codec, observer });
    assert.ok(result.ok && result.value === fresh);
  }
  assert.deepEqual(reasons, ["decode", "decode"]);
});

test("TupleKeyring and TypedCache apply group TTLs", async () => {
  type Specs = KeySpec<["user", "profile", id: string], { name: string }> | KeySpec<["user", "seen", id: string], Temporal.Instant>;
  const keys = new TupleKeyring<Specs>({ "user:profile": 300, "user:seen": 60 });
  assert.deepEqual(keys.key(["user", "seen", "a:b"]), {
    key: "user:seen:a%3Ab",
    tuple: ["user", "seen", "a:b"],
    ttlSeconds: 60,
  });

  assert.equal("ttlSeconds" in new TupleKeyring<Specs>({ "user:seen": 60 }).key(["user", "profile", "1"]), false);
  assert.equal("ttlSeconds" in new TupleKeyring<Specs>().key(["user", "seen", "1"]), false);

  const cache = new TypedCache<Specs>({ store: new MemoryKeyValueStore(), keys });
  const first = await cache.get(["user", "profile", "1"], async () => ({ name: "Ada" }));
  assert.equal(first.ok && first.value.name, "Ada");
  assert.ok((await cache.invalidate(["user", "profile", "1"])).ok);
  const reloaded = await cache.get(["user", "profile", "1"], async () => ({ name: "Grace" }));
  assert.equal(reloaded.ok && reloaded.value.name, "Grace");
});

test("KeyRegistry rejects duplicate templates", () => {
  const registry = new KeyRegistry();
  assert.ok(registry.define<[string], number>({ namespace: "a", name: "b", ttlSeconds: 1 }).ok);
  const dup = registry.define<[string], number>({ namespace: "a", name: "b" });
  assert.ok(!dup.ok && dup.error instanceof DuplicateKeyError && dup.error.template === "a:b");
  assert.deepEqual([...registry.entries()], [["a:b", 1]]);
});

test("MemoryBlobStorage stores copies and pages by key", async () => {
  const blobs = new MemoryBlobStorage({ now: () => 5 });
  const body = new Uint8Array([1, 2, 3]);
  await blobs.put("a/1", body, { contentType: "text/plain", metadata: { m: "1" } });
  body[0] = 9;
  await blobs.put("a/2", new Uint8Array());
  await blobs.put("b/1", new Uint8Array());
  const got = await blobs.get("a/1");
  assert.deepEqual([...got!.body], [1, 2, 3]);
  assert.deepEqual(await blobs.head("a/1"), { key: "a/1", size: 3, contentType: "text/plain", metadata: { m: "1" }, uploadedAt: 5 });
  assert.equal(await exists(blobs, "a/1"), true);

  const page1 = await blobs.list({ prefix: "a/", limit: 1 });
  assert.deepEqual(page1.objects.map(o => o.key), ["a/1"]);
  const page2 = await blobs.list({ prefix: "a/", limit: 1, cursor: page1.cursor! });
  assert.deepEqual(page2.objects.map(o => o.key), ["a/2"]);
  assert.equal(page2.cursor, undefined);
  await blobs.delete("a/1");
  assert.equal(await exists(blobs, "a/1"), false);
  assert.equal(await blobs.get("a/1"), undefined);
});

test("MemoryRateLimiter denies over quota without consuming and resets", async () => {
  let now = 0;
  const limiter = new MemoryRateLimiter({ limit: 3, windowSeconds: 1, now: () => now });
  assert.deepEqual(await limiter.limit("k", { cost: 2 }), { allowed: true, remaining: 1, resetAt: 1000 });
  assert.deepEqual(await limiter.limit("k", { cost: 2 }), { allowed: false, remaining: 1, resetAt: 1000 });
  assert.deepEqual(await limiter.limit("k"), { allowed: true, remaining: 0, resetAt: 1000 });
  now = 1000;
  assert.deepEqual(await limiter.limit("k"), { allowed: true, remaining: 2, resetAt: 2000 });
});
