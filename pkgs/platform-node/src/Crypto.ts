/**
 * Synchronous hashing and HMAC for Node, next to everything in `modus.ts/crypto`
 * (including `Digest`, `Mac`, `SecureRandom` and `Aead`).
 *
 * Use the asynchronous `Digest` and `Mac` when code must also run in a browser.
 * Use these when you want the result immediately, for example in a plain
 * callback. Text arguments are UTF-8. Binary results are plain `Uint8Array`s.
 * Both support `SHA-256`, `SHA-384` and `SHA-512`. Only digests also support legacy `SHA-1`.
 *
 * @example
 * ```ts
 * import { Crypto } from "@modus.ts/platform-node";
 *
 * const hash = Crypto.sha256Hex("abc");
 * if (hash.isOk()) console.log(hash.value); // "ba7816bf…15ad"
 * ```
 * @module
 */
import { createHash, createHmac, timingSafeEqual as equal } from "node:crypto";
import { Result } from "modus.ts";
import { Algorithm, CryptoError, supported } from "modus.ts/crypto/internal";

export * from "modus.ts/crypto";
export { Algorithm };

/**
 * SHA-1 is legacy, only for interoperability with formats that require it (XML-DSig/XAdES).
 * Never use SHA-1 for collision resistance or new designs.
 */
export const DigestAlgorithm = Object.freeze({ ...Algorithm, SHA1: "SHA-1" } as const);
export type DigestAlgorithm = typeof DigestAlgorithm[keyof typeof DigestAlgorithm];

type Input = string | Uint8Array;

function compute(
  operation: "digest" | "hmac", algorithm: DigestAlgorithm, fn: (name: string) => Uint8Array<ArrayBuffer>,
): Result<Uint8Array<ArrayBuffer>, CryptoError> {
  return Result.try({
    try: () => {
      if (operation === "digest" && algorithm === "SHA-1") return fn("sha1");
      if (!supported(algorithm)) throw new TypeError("Unsupported algorithm");
      return fn(algorithm.replace("-", "").toLowerCase());
    },
    catch: cause => new CryptoError({ operation, cause, message: `Node crypto failed during ${operation}` }),
  });
}

/**
 * Hash a message synchronously.
 * @param algorithm - SHA-256, SHA-384 or SHA-512. SHA-1 is for legacy interoperability only.
 * @param data - UTF-8 text or raw bytes.
 * @returns The digest bytes or a CryptoError.
 * @example
 * ```ts
 * Crypto.digest("SHA-256", "abc").map(bytes => bytes.length); // Ok(32)
 * ```
 * @category hashing
 */
export const digest = (algorithm: DigestAlgorithm, data: Input) =>
  compute("digest", algorithm, name => new Uint8Array(createHash(name).update(data).digest()));

/**
 * Lowercase SHA-256 hexadecimal fingerprint, computed synchronously.
 * @param data - UTF-8 text or raw bytes.
 * @example
 * ```ts
 * Crypto.sha256Hex("abc"); // Ok("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
 * ```
 * @category hashing
 */
export const sha256Hex = (data: Input) => digest("SHA-256", data).map(bytes => bytes.toHex());

/**
 * Digest as standard padded Base64, for binary-to-text interchange.
 * @param algorithm - SHA-256, SHA-384 or SHA-512. SHA-1 is for legacy interoperability only.
 * @param data - UTF-8 text or raw bytes.
 * @category hashing
 */
export const digestBase64 = (algorithm: DigestAlgorithm, data: Input) =>
  digest(algorithm, data).map(bytes => bytes.toBase64());

/**
 * Compute a full HMAC tag synchronously.
 * @param algorithm - SHA-2 algorithm used with the secret.
 * @param key - Non-empty secret bytes or UTF-8 text.
 * @param message - Exact payload to authenticate.
 * @returns Tag bytes or a CryptoError for invalid keys or provider failures.
 * @example
 * ```ts
 * const key = Crypto.SecureRandom.randomBytes(32);
 * const tag = key.andThen(secret => Crypto.hmac("SHA-256", secret, "payload"));
 * ```
 * @category authentication
 */
export const hmac = (algorithm: Algorithm, key: Input, message: Input) =>
  compute("hmac", algorithm, name => {
    if (!key.length) throw new TypeError("Empty HMAC key");
    return new Uint8Array(createHmac(name, key).update(message).digest());
  });

/**
 * Lowercase hexadecimal HMAC tag. Text arguments use UTF-8. Parameters are the same as {@link hmac}.
 * @category authentication
 */
export const hmacHex = (algorithm: Algorithm, key: Input, message: Input) =>
  hmac(algorithm, key, message).map(bytes => bytes.toHex());

/**
 * Compare two byte arrays in constant time. Use this, not `===` or a loop, to check a MAC tag.
 * Arrays of different length return `false` at once, which reveals only the length.
 * @example
 * ```ts
 * Crypto.timingSafeEqual(expectedTag, receivedTag);
 * ```
 * @category authentication
 */
export const timingSafeEqual = (a: Uint8Array, b: Uint8Array): boolean =>
  a.byteLength === b.byteLength && equal(a, b);
