/**
 * HMAC with SHA-2. Keys generated or imported here are non-extractable Web Crypto
 * keys. Sign and verify the same bytes, including any whitespace in text.
 *
 * @example
 * ```ts
 * import { Base64, Mac, Result } from "modus-ts";
 *
 * const signed = await Result.gen(async function* () {
 *   const key = yield* Result.await(Mac.generateKey());
 *   const payload = "quantity=42";
 *   const tag = yield* Result.await(Mac.sign(payload, key));
 *   const verified = yield* Result.await(Mac.verify(payload, tag, key));
 *   return Result.ok({ tag: Base64.encodeUrl(tag), verified });
 * });
 *
 * if (signed.isOk()) console.log(signed.value.verified); // true
 * ```
 * @module
 */
import { ValidationError, input, run, supported, type Algorithm } from "./internal.ts";
export { CryptoError, Algorithm } from "./internal.ts";

function parameters(hash: Algorithm) {
  if (!supported(hash)) throw new ValidationError("UnsupportedAlgorithm", "Unsupported HMAC algorithm");
  return { name: "HMAC", hash };
}

function check(key: CryptoKey) {
  const algorithm = key.algorithm as HmacKeyAlgorithm;
  if (algorithm.name !== "HMAC" || !supported(algorithm.hash.name))
    throw new ValidationError("InvalidKey", "Expected an HMAC key with a SHA-2 hash");
}

/**
 * Generate a non-extractable HMAC key for signing and verification.
 *
 * @param algorithm - SHA-2 hash to bind to the key. Defaults to SHA-256.
 * @param provider - Optional Web Crypto provider for this call.
 * @returns A secret CryptoKey or a CryptoError if generation fails.
 * @example
 * ```ts
 * (await Mac.generateKey("SHA-512")).unwrap().extractable; // false
 * ```
 * @category keys
 */
export const generateKey = (algorithm: Algorithm = "SHA-256", provider?: Crypto) =>
  run("generateKey", async web =>
    web.subtle.generateKey(parameters(algorithm), false, ["sign", "verify"]) as Promise<CryptoKey>, provider);

/**
 * Import existing secret bytes as a non-extractable HMAC key.
 *
 * @param v - Non-empty secret bytes. The caller retains the original buffer.
 * @param algorithm - SHA-2 hash to bind to the key. Defaults to SHA-256.
 * @param provider - Optional Web Crypto provider for this call.
 * @returns A secret CryptoKey or a CryptoError for an invalid key or unavailable provider.
 * @example
 * ```ts
 * const secret = SecureRandom.randomBytes(32).unwrap();
 * const key = (await Mac.key(secret)).unwrap();
 * ```
 * @category keys
 */
export const key = (v: Uint8Array, algorithm: Algorithm = "SHA-256", provider?: Crypto) =>
  run("importKey", async web => {
    if (!v.byteLength) throw new ValidationError("InvalidKey", "Empty HMAC key");
    return web.subtle.importKey("raw", input(v), parameters(algorithm), false, ["sign", "verify"]);
  }, provider);

/**
 * Authenticate a message using the hash bound to the key.
 *
 * @param v - UTF-8 text or raw bytes.
 * @param key - HMAC key with sign usage.
 * @param provider - Optional Web Crypto provider for this call.
 * @returns The full tag or a CryptoError for an incompatible key or provider failure.
 * @example
 * ```ts
 * const key = (await Mac.generateKey()).unwrap();
 * (await Mac.sign("hello", key)).unwrap().length; // 32
 * ```
 * @category authentication
 */
export const sign = (v: string | Uint8Array, key: CryptoKey, provider?: Crypto) =>
  run("sign", async web => {
    check(key);
    return new Uint8Array(await web.subtle.sign("HMAC", key, input(v)));
  }, provider);

/**
 * Verify a complete HMAC tag with Web Crypto.
 *
 * @param v - UTF-8 text or raw bytes to authenticate.
 * @param tag - Expected tag bytes, decoded from their transport encoding.
 * @param key - HMAC key with verify usage.
 * @param provider - Optional Web Crypto provider for this call.
 * @returns Ok(false) for a mismatch. Incompatible keys and provider failures give CryptoError.
 * @example
 * ```ts
 * const key = (await Mac.generateKey()).unwrap();
 * const tag = (await Mac.sign("hello", key)).unwrap();
 * (await Mac.verify("changed", tag, key)).unwrap(); // false
 * ```
 * @category authentication
 */
export const verify = (v: string | Uint8Array, tag: Uint8Array, key: CryptoKey, provider?: Crypto) =>
  run("verify", async web => {
    check(key);
    return web.subtle.verify("HMAC", key, input(tag), input(v));
  }, provider);
