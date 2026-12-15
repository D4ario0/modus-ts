import { expect, expectTypeOf, it, vi } from "vite-plus/test";
import { _thunk, type Thunk } from "../src/internal/thunk.ts";

it("initializes lazily and shares values per instance, even with the same id", () => {
  const init = vi.fn(() => ({ count: 0 }));
  const first = _thunk("counter", init);
  const second = _thunk("counter", init);

  expectTypeOf(first).toEqualTypeOf<Thunk<{ count: number }>>();
  expect(first.id).toBe("counter");
  expect(init).not.toHaveBeenCalled();
  expect(first()).toBe(first());
  expect(second()).not.toBe(first());
  expect(init).toHaveBeenCalledTimes(2);
});

it("caches undefined", () => {
  const init = vi.fn(() => undefined);
  const get = _thunk("empty", init);
  expect(get()).toBeUndefined();
  expect(get()).toBeUndefined();
  expect(init).toHaveBeenCalledTimes(1);
});

it("retries after a synchronous throw", () => {
  let attempts = 0;
  const get = _thunk("retry", () => {
    if (++attempts === 1) throw new Error("unavailable");
    return attempts;
  });
  expect(get).toThrow("unavailable");
  expect(get()).toBe(2);
  expect(get()).toBe(2);
});

it("shares the same promise before and after rejection", async () => {
  const get = _thunk("async", async () => { throw new Error("offline"); });
  const pending = get();
  expect(get()).toBe(pending);
  await expect(pending).rejects.toThrow("offline");
  expect(get()).toBe(pending);
});
