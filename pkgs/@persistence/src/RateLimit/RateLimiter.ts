/**
 * Check and consume per-key quotas. Extend {@link RateLimiter} to adapt Cloudflare's
 * rate limiting binding, Redis or an API gateway. {@link MemoryRateLimiter} is a
 * fixed-window, in-process reference adapter.
 *
 * @example
 * ```ts
 * import { MemoryRateLimiter } from "@modus.ts/persistence";
 *
 * const limiter = new MemoryRateLimiter({ limit: 10, windowSeconds: 60 });
 * const decision = await limiter.limit("ip:203.0.113.7");
 * if (!decision.allowed) console.log(`retry at ${new Date(decision.resetAt).toISOString()}`);
 * ```
 * @module
 */

/**
 * Outcome of a quota check.
 * @category types
 */
export interface RateLimitDecision {
  readonly allowed: boolean;
  /** Units left in the current window after this call. Never negative. */
  readonly remaining: number;
  /** Milliseconds since the epoch when the quota refills. */
  readonly resetAt: number;
}

/**
 * Options accepted by {@link RateLimiter.limit}.
 * @category types
 */
export interface RateLimitOptions {
  /** Units to consume. Defaults to 1. */
  readonly cost?: number;
}

/**
 * Base class for rate limiter adapters. Subclasses implement `limit`.
 *
 * @category construction
 */
export abstract class RateLimiter {
  /**
   * Consume `cost` units for `key` when enough remain. A denied call consumes nothing.
   */
  abstract limit(key: string, options?: RateLimitOptions): Promise<RateLimitDecision>;
}

/**
 * Options for {@link MemoryRateLimiter}.
 * @category configuration
 */
export interface MemoryRateLimiterOptions {
  /** Units allowed per window. */
  readonly limit: number;
  readonly windowSeconds: number;
  /** Wall clock in milliseconds. Defaults to `Date.now`. */
  readonly now?: () => number;
}

/**
 * Fixed-window limiter for tests and single-process servers. Windows start at the
 * first call for a key, so a burst at a window boundary can reach twice the limit.
 * Expired windows are replaced on the next call for that key, not swept.
 *
 * @category construction
 */
export class MemoryRateLimiter extends RateLimiter {
  readonly #windows = new Map<string, { used: number; resetAt: number }>();
  readonly #options: MemoryRateLimiterOptions;
  readonly #now: () => number;

  constructor(options: MemoryRateLimiterOptions) {
    super();
    this.#options = options;
    this.#now = options.now ?? Date.now;
  }

  async limit(key: string, options: RateLimitOptions = {}): Promise<RateLimitDecision> {
    const { cost = 1 } = options;
    const now = this.#now();
    let window = this.#windows.get(key);
    if (!window || window.resetAt <= now) {
      window = { used: 0, resetAt: now + this.#options.windowSeconds * 1000 };
      this.#windows.set(key, window);
    }
    const allowed = window.used + cost <= this.#options.limit;
    if (allowed) window.used += cost;
    return { allowed, remaining: Math.max(0, this.#options.limit - window.used), resetAt: window.resetAt };
  }
}
