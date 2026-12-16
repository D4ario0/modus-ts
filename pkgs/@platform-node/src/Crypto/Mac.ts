/**
 * HMAC on `node:crypto`. Empty keys are rejected.
 * @module
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { Result } from "modus.ts/Result";
import { nameOf, type Algorithm } from "./Hash.ts";
import { fail, node, plain, type Input } from "./internal.ts";

/**
 * Authenticate `data` with `key`. `SHA-1` is legacy interoperability only.
 * @category authentication
 */
export const hmac = (algorithm: Algorithm, key: Input, data: Input) =>
  key.length
    ? node("hmac", () => plain(createHmac(nameOf(algorithm), key).update(data).digest()), "InvalidArgument")
    : fail("hmac", "InvalidKey", "Empty HMAC key");

/**
 * Recompute the tag and compare it in constant time. A tag of the wrong length is `Ok(false)`.
 * @category authentication
 */
export const verify = (algorithm: Algorithm, key: Input, data: Input, tag: Uint8Array) =>
  hmac(algorithm, key, data).map(expected => expected.byteLength === tag.byteLength && timingSafeEqual(expected, tag));
