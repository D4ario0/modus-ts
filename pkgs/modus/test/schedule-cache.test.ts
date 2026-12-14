import assert from "node:assert/strict";
import { test } from "node:test";
import * as Schedule from "../src/Schedule.ts";
import * as Cache from "../src/Cache.ts";
import { Result, isPanic } from "../src/Result.ts";

test("retry observes bounded exponential backoff and preserves final errors", async () => {
  const delays: number[] = [];
  let attempts = 0;
  const policy = Schedule.jitter(Schedule.exponential(100, { retries: 3, maxDelay: 250 }), () => 0.5);
  const result = await Schedule.retry(policy, () => (++attempts === 4 ? Result.ok("ok") : Result.err("no")), {
    sleep: (ms) => {
      delays.push(ms);
    },
  });
  assert.equal(result.unwrap(), "ok");
  assert.deepEqual(delays, [50, 100, 125]);
  const stopped = await Schedule.retry(
    Schedule.whileError(Schedule.recurs(5), (error: string) => error !== "stop"),
    () => Result.err("stop"),
  );
  assert.ok(stopped.isErr());
  assert.equal(stopped.error, "stop");
  assert.throws(() => Schedule.recurs(-1), RangeError);
  await assert.rejects(
    Schedule.retry(Schedule.recurs(1), () => {
      throw Error("defect");
    }),
    isPanic,
  );
});

test("cache evicts least recently used and expires at TTL boundary", () => {
  let now = 0;
  const c = Cache.make<string, number | undefined>({ capacity: 2, ttl: 10, clock: () => now });
  Cache.set(c, "a", undefined);
  Cache.set(c, "b", 2);
  Cache.get(c, "a");
  Cache.set(c, "c", 3);
  assert.equal(Cache.get(c, "b"), undefined);
  assert.equal(Cache.size(c), 2);
  now = 10;
  assert.equal(Cache.size(c), 0);
  assert.throws(() => Cache.make({ capacity: -1 }), RangeError);
});

test("loads deduplicate, failures retry, and invalidation prevents stale writes", async () => {
  const c = Cache.make<string, number, string>({ capacity: 2 });
  let calls = 0;
  let resolve!: (value: Result<number, string>) => void;
  const loader = () => {
    calls++;
    return new Promise<Result<number, string>>((r) => {
      resolve = r;
    });
  };
  const a = Cache.getOrLoad(c, "k", loader),
    b = Cache.getOrLoad(c, "k", loader);
  await Promise.resolve();
  assert.equal(calls, 1);
  Cache.invalidate(c, "k");
  const fresh = Cache.getOrLoad(c, "k", () => Result.ok(2));
  resolve(Result.ok(1));
  assert.equal((await a).unwrap(), 1);
  assert.equal((await b).unwrap(), 1);
  assert.equal((await fresh).unwrap(), 2);
  assert.equal(Cache.get(c, "k"), 2);
  assert.ok((await Cache.getOrLoad(c, "x", () => Result.err("bad"))).isErr());
  assert.equal((await Cache.getOrLoad(c, "x", () => Result.ok(3))).unwrap(), 3);
  await assert.rejects(
    Cache.getOrLoad(c, "z", () => {
      throw Error("defect");
    }),
    isPanic,
  );
});

test("expired recent entries are purged before eviction", () => {
  let now = 0;
  const c = Cache.make<string, number>({ capacity: 2, ttl: 10, clock: () => now });
  Cache.set(c, "old", 1);
  now = 5;
  Cache.set(c, "live", 2);
  Cache.get(c, "old");
  now = 10;
  Cache.set(c, "new", 3);
  assert.equal(Cache.get(c, "live"), 2);
  assert.equal(Cache.get(c, "new"), 3);
});

test("a manual cache write wins over an older shared load", async () => {
  const cache = Cache.make<string, number, string>({ capacity: 1 });
  const pending = Cache.getOrLoad(cache, "a", () => Result.ok(1));
  Cache.set(cache, "a", 2);
  assert.equal((await pending).unwrap(), 1);
  assert.equal(Cache.get(cache, "a"), 2);
  if (false) {
    // @ts-expect-error Concurrent loaders must share the cache's error type.
    await Cache.getOrLoad(cache, "a", () => Result.err(42));
  }
});

test("cached undefined is a hit and concurrent loader defects release all callers", async () => {
  const cache = Cache.make<string, number | undefined>({ capacity: 2 });
  Cache.set(cache, "empty", undefined);
  assert.equal((await Cache.getOrLoad(cache, "empty", () => assert.fail())).unwrap(), undefined);
  const broken = Cache.getOrLoad(cache, "missing", async () => {
    throw Error("bad load");
  });
  const joined = Cache.getOrLoad(cache, "missing", () => Result.ok(2));
  await Promise.all([assert.rejects(broken, isPanic), assert.rejects(joined, isPanic)]);
  assert.equal((await Cache.getOrLoad(cache, "missing", () => Result.ok(3))).unwrap(), 3);
});
