/**
 * In-process adapter for {@link RateLimiter.make}, for tests and single-process servers.
 *
 * @example
 * ```ts
 * import { MemoryRateLimitAdapter, RateLimiter } from "@modus.ts/persistence";
 *
 * const limiter = RateLimiter.make("Api", MemoryRateLimitAdapter({ limit: 3, windowSeconds: 1 }));
 * await limiter.allow("k", { cost: 2 }); // Ok(true)
 * ```
 * @module
 */
import type { RateLimiterArgs } from "./RateLimiter.ts";

/**
 * Options for {@link MemoryRateLimitAdapter}.
 * @category configuration
 */
export interface MemoryRateLimitAdapterOptions {
  /** Units allowed per window. */
  readonly limit: number;
  readonly windowSeconds: number;
  /** Wall clock in milliseconds. Defaults to `Date.now`. */
  readonly now?: () => number;
}

/**
 * Fixed-window adapter. A call is allowed only when `used + cost` stays within `limit`, and a denied
 * call consumes nothing. Windows start at the first call for a key, so a burst at a window boundary
 * can reach twice the limit. Expired windows are replaced on the next call for that key, not swept.
 * Cloudflare's binding is looser: it allows a call while the count before the call is below the limit,
 * so a weighted call can overshoot.
 *
 * @category construction
 */
export function MemoryRateLimitAdapter(options: MemoryRateLimitAdapterOptions): RateLimiterArgs {
  const { limit, windowSeconds, now = Date.now } = options;
  const windows = new Map<string, { used: number; resetAt: number }>();

  return {
    limit,
    windowSeconds,
    allow: async (key, cost) => {
      const at = now();
      let window = windows.get(key);
      if (!window || window.resetAt <= at) {
        window = { used: 0, resetAt: at + windowSeconds * 1000 };
        windows.set(key, window);
      }
      if (window.used + cost > limit) return false;
      window.used += cost;
      return true;
    },
  };
}
