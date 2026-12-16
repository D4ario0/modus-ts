/**
 * Synchronous HMAC over any {@link Hasher}.
 *
 * @example
 * ```ts
 * import { Hash, Mac } from "@modus.ts/crypto/Sync";
 *
 * const key = crypto.getRandomValues(new Uint8Array(32));
 * const tag = Mac.hmac(Hash.sha256, key, "message");
 * Mac.verify(Hash.sha256, key, "message", tag); // true
 * ```
 * @module
 */
import { hmac as nobleHmac } from "@noble/hashes/hmac.js";
import * as Bytes from "modus.ts/Bytes";
import { bytes, type Hasher, type Input } from "./Hash.ts";

/**
 * Authenticate `data` with `key`. Keys longer than the hash block are hashed first, as RFC 2104 specifies.
 * @category authentication
 */
export function hmac(hash: Hasher, key: Input, data: Input): Uint8Array<ArrayBuffer> {
  return nobleHmac(hash.raw, bytes(key), bytes(data)) as Uint8Array<ArrayBuffer>;
}

/**
 * Recompute the tag and compare it in constant time.
 * @category authentication
 */
export function verify(hash: Hasher, key: Input, data: Input, tag: Uint8Array): boolean {
  return Bytes.equalsConstantTime(hmac(hash, key, data), tag);
}
