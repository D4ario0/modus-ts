import assert from "node:assert/strict";
import { test } from "node:test";
import { Cache, Deferred, Result, Schedule, Semaphore } from "modus-ts";
import * as directCache from "modus-ts/cache";
import * as directDeferred from "modus-ts/deferred";
import * as directSchedule from "modus-ts/schedule";
import * as directSemaphore from "modus-ts/semaphore";

test("concurrent callers share one retry sequence and release all permits", async () => {
  const cache = directCache.make<string, number, string>({ capacity: 4 });
  const gate = directDeferred.make<void>();
  const limit = directSemaphore.make(2);
  const policy = directSchedule.recurs(1);
  let attempts = 0;
  let peak = 0;
  const load = () =>
    Schedule.retry(policy, async (): Promise<Result<number, string>> => {
      const attempt = ++attempts;
      const lease = (await Semaphore.acquire(limit)).unwrap();
      try {
        peak = Math.max(peak, limit.capacity - Semaphore.available(limit));
        await Deferred.await(gate);
        return attempt <= 2 ? Result.err("temporary") : Result.ok(42);
      } finally {
        lease.release();
      }
    });
  const requests = Array.from({ length: 60 }, (_, i) => Cache.getOrLoad(cache, String(i % 2), load));
  Deferred.succeed(gate, undefined);
  const results = await Promise.all(requests);
  assert.equal(peak, 2);
  assert.equal(attempts, 4);
  assert.equal(Semaphore.available(limit), 2);
  assert.equal(Cache.size(cache), 2);
  assert.ok(results.every((result) => result.unwrap() === 42));
});

test("generic retry policies preserve the loader's specific error type", async () => {
  const cache = Cache.make<string, number, string>({ capacity: 1 });
  const result = await Cache.getOrLoad(cache, "price", () =>
    Schedule.retry(Schedule.recurs(0), (): Result<number, string> => Result.err("busy")),
  );
  assert.ok(result.isErr());
  assert.equal(result.error, "busy");
});
