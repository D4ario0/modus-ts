/**
 * One-shot SHA-2 hashes using Web Crypto, plus SHA-1 for legacy formats. Strings are encoded as UTF-8.
 * Use Mac for authenticated messages. A digest alone carries no proof of origin.
 *
 * @example
 * ```ts
 * import { Digest, Hex } from "modus.ts";
 * const hex = (await Digest.sha256("abc")).map(Hex.encode).unwrap();
 * ```
 * @module
 */
import { ValidationError, input, run, supported, type Algorithm } from "./internal.ts";
export { CryptoError, Algorithm } from "./internal.ts";

/**
 * Compute a SHA-2 message digest.
 *
 * @param v - Text or the visible bytes of a typed array.
 * @param algorithm - SHA-256 by default. SHA-384 and SHA-512 are also supported.
 * @param provider - Optional Web Crypto provider for this call.
 * @returns The digest bytes or a CryptoError if Web Crypto cannot hash the input.
 * @example
 * ```ts
 * (await Digest.digest("abc", "SHA-384")).unwrap().length; // 48
 * ```
 * @category hashing
 */
export const digest = (v: string | Uint8Array, algorithm: Algorithm = "SHA-256", provider?: Crypto) =>
  run("digest", async web => {
    if (!supported(algorithm)) throw new ValidationError("UnsupportedAlgorithm", "Unsupported digest algorithm");
    return new Uint8Array(await web.subtle.digest(algorithm, input(v)));
  }, provider);

/**
 * Compute a SHA-256 digest.
 *
 * @param v - UTF-8 text or raw bytes.
 * @param provider - Optional Web Crypto provider for this call.
 * @returns 32 bytes or a CryptoError if hashing fails.
 * @example
 * ```ts
 * (await Digest.sha256("abc")).unwrap().length; // 32
 * ```
 * @category hashing
 */
export const sha256 = (v: string | Uint8Array, provider?: Crypto) => digest(v, "SHA-256", provider);

/**
 * Compute a SHA-384 digest.
 *
 * @param v - UTF-8 text or raw bytes.
 * @param provider - Optional Web Crypto provider for this call.
 * @returns 48 bytes or a CryptoError if hashing fails.
 * @example
 * ```ts
 * (await Digest.sha384("abc")).unwrap().length; // 48
 * ```
 * @category hashing
 */
export const sha384 = (v: string | Uint8Array, provider?: Crypto) => digest(v, "SHA-384", provider);

/**
 * Compute a SHA-512 digest.
 *
 * @param v - UTF-8 text or raw bytes.
 * @param provider - Optional Web Crypto provider for this call.
 * @returns 64 bytes or a CryptoError if hashing fails.
 * @example
 * ```ts
 * (await Digest.sha512("abc")).unwrap().length; // 64
 * ```
 * @category hashing
 */
export const sha512 = (v: string | Uint8Array, provider?: Crypto) => digest(v, "SHA-512", provider);

/**
 * Compute a SHA-1 digest, for formats that require it: XML-DSig and XAdES digests, Git object
 * ids, legacy checksums. SHA-1 is not collision resistant. Do not choose it for new designs,
 * and do not use it where an attacker could pick the input. It is deliberately not accepted
 * by {@link digest}, `Mac` or `Kdf`.
 *
 * @param v - UTF-8 text or raw bytes.
 * @param provider - Optional Web Crypto provider for this call.
 * @returns 20 bytes or a CryptoError if hashing fails.
 * @example
 * ```ts
 * (await Digest.sha1("abc")).unwrap().toHex(); // "a9993e364706816aba3e25717850c26c9cd0d89d"
 * ```
 * @category hashing
 */
export const sha1 = (v: string | Uint8Array, provider?: Crypto) =>
  run("digest", async web => new Uint8Array(await web.subtle.digest("SHA-1", input(v))), provider);
