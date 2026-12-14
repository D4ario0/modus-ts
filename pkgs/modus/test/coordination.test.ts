import assert from "node:assert/strict";
import { test } from "node:test";
import * as Semaphore from "../src/Semaphore.ts";
import * as Deferred from "../src/Deferred.ts";
import { isPanic } from "../src/internal/result.ts";

test("semaphore grants weighted requests in FIFO order and releases only once", async () => {
  const s = Semaphore.make(3);
  const first = (await Semaphore.acquire(s, 2)).unwrap();
  const order: string[] = [];
  const second = Semaphore.acquire(s, 2).then((r) => {
    order.push("second");
    return r.unwrap();
  });
  const third = Semaphore.acquire(s, 1).then((r) => {
    order.push("third");
    return r.unwrap();
  });
  assert.equal(Semaphore.tryAcquire(s), undefined);
  first.release();
  const p2 = await second;
  const p3 = await third;
  assert.deepEqual(order, ["second", "third"]);
  first.release();
  assert.equal(Semaphore.available(s), 0);
  p2.release();
  p3.release();
  assert.equal(Semaphore.available(s), 3);
  assert.throws(() => Semaphore.acquire(s, 4), RangeError);
});

test("aborting a queued request unblocks its successor", async () => {
  const s = Semaphore.make(2);
  const held = (await Semaphore.acquire(s)).unwrap();
  const controller = new AbortController();
  const cancelled = Semaphore.acquire(s, 2, controller.signal);
  const next = Semaphore.acquire(s);
  controller.abort();
  const cancelledResult = await cancelled;
  assert.ok(cancelledResult.isErr());
  assert.ok(cancelledResult.error instanceof Semaphore.Interrupted);
  const permit = (await next).unwrap();
  held.release();
  permit.release();
  assert.equal(Semaphore.available(s), 2);
});

test("withPermits releases after callback rejection and guards defects", async () => {
  const s = Semaphore.make(1);
  await assert.rejects(
    Semaphore.withPermits(s, 1, () => {
      throw new Error("oops");
    }),
    isPanic,
  );
  assert.equal(Semaphore.available(s), 1);
});

test("deferred shares one immutable completion with all waiters", async () => {
  const d = Deferred.make<number, string>();
  const a = Deferred.await(d);
  const b = Deferred.await(d);
  assert.equal(Deferred.poll(d), undefined);
  assert.equal(Deferred.fail(d, "bad"), true);
  assert.equal(Deferred.succeed(d, 3), false);
  const result = await a;
  assert.ok(result.isErr());
  assert.equal(result.error, "bad");
  assert.equal(await a, await b);
  const polled = Deferred.poll(d);
  assert.ok(polled?.isErr());
  assert.equal(polled.error, "bad");
  const success = Deferred.make<undefined>();
  assert.ok(Deferred.succeed(success, undefined));
  assert.ok(Deferred.isDone(success));
  assert.equal((await Deferred.await(success)).unwrap(), undefined);
});

// Compile-time checks: stateful handles must not be structurally forged or widened.
function typeChecks(
  unknownValue: Deferred.Deferred<unknown, unknown>,
  textValue: Deferred.Deferred<string, string>,
) {
  // @ts-expect-error A plain object is not a semaphore.
  Semaphore.available({ capacity: 1 });
  // @ts-expect-error Deferred value types are invariant.
  const text: Deferred.Deferred<string, unknown> = unknownValue;
  // @ts-expect-error Deferred error types are invariant.
  const error: Deferred.Deferred<unknown, string> = unknownValue;
  // @ts-expect-error Widening would allow completing with the wrong value.
  const widened: Deferred.Deferred<unknown, string> = textValue;
  void [text, error, widened];
}
void typeChecks;
