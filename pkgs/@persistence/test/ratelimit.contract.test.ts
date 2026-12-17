import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { MemoryRateLimitAdapter, RateLimiter, type RateLimiterArgs } from "@modus.ts/persistence";

type Setup = () => Promise<{ args: RateLimiterArgs; dispose?: () => Promise<void> }>;

/** What every adapter must do: allow up to the limit, then deny, per key, without charging denied calls. */
function rateLimiterContract(name: string, setup: Setup) {
  describe(`RateLimiter over ${name}`, () => {
    let limiter: RateLimiter;
    let dispose: (() => Promise<void>) | undefined;
    const key = () => `contract:${crypto.randomUUID()}`;

    before(async () => {
      const ready = await setup();
      limiter = RateLimiter.make(name, ready.args);
      dispose = ready.dispose;
    });
    after(async () => dispose?.());

    it("allows up to the limit and then denies", async () => {
      const k = key();
      const results = [];
      for (let i = 0; i < 4; i++) results.push((await limiter.allow(k)).getOrThrow());
      assert.deepEqual(results, [true, true, false, false]);
    });

    it("counts each key separately", async () => {
      const [a, b] = [key(), key()];
      for (let i = 0; i < 3; i++) await limiter.allow(a);
      assert.equal((await limiter.allow(a)).getOrThrow(), false);
      assert.equal((await limiter.allow(b)).getOrThrow(), true);
    });

    it("charges a weighted call its cost", async () => {
      const k = key();
      assert.equal((await limiter.allow(k, { cost: 2 })).getOrThrow(), true);
      assert.equal((await limiter.allow(k)).getOrThrow(), false);
    });
  });
}

// Both adapters are declared with limit 2 per 10 seconds, the smallest period Cloudflare allows.
rateLimiterContract("MemoryRateLimitAdapter", async () => ({
  args: MemoryRateLimitAdapter({ limit: 2, windowSeconds: 10 }),
}));

rateLimiterContract("a Cloudflare rate limit binding (Miniflare)", async () => {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: "export default { fetch: () => new Response('ok') }",
      compatibilityDate: "2025-01-01",
      ratelimits: { LIMITER: { namespace_id: "1001", simple: { limit: 2, period: 10 } } },
    }),
  );
  await mf.ready;
  const { LIMITER } = (await mf.getBindings()) as { LIMITER: { limit(options: { key: string; delta?: number }): Promise<{ success: boolean }> } };
  return {
    // The binding enforces the limit configured in Wrangler. These numbers only describe it.
    args: {
      limit: 2,
      windowSeconds: 10,
      allow: async (key, cost) => (await LIMITER.limit({ key, delta: cost })).success,
    },
    dispose: () => mf.dispose(),
  };
});
