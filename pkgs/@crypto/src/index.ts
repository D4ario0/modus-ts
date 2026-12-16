/**
 * Start here for Web Crypto in browsers, Workers and Node. Use SecureRandom
 * for synchronous randomness and @modus.ts/crypto/Sync for synchronous primitives.
 *
 * @example
 * ```ts
 * import { Hash, SecureRandom } from "@modus.ts/crypto";
 *
 * const digest = await Hash.digest("hello");
 * const id = SecureRandom.uuidV4();
 * ```
 * @module
 */
export * from "./Web.ts";
export { CryptoError, isCryptoError } from "./CryptoError.ts";
export * as SecureRandom from "./SecureRandom.ts";

/** @deprecated Import the operations directly from @modus.ts/crypto. */
export * as Web from "./Web.ts";
/** @deprecated Import synchronous operations from @modus.ts/crypto/Sync. */
export * as Sync from "./Sync.ts";
