/**
 * Derive bytes with HKDF or PBKDF2. Use HKDF for shared secrets and Password
 * for storing passwords. All output lengths are in bytes.
 * @example
 * ```ts
 * import { Kdf } from "modus.ts";
 * const bytes = await Kdf.hkdf(secret, { salt, info: "app/v1" });
 * ```
 * @module
 */
import { input, run, supported, ValidationError, type Algorithm } from "./internal.ts";

/** Common key derivation parameters. */
export interface Options {
  salt: Uint8Array;
  /** Defaults to SHA-256. */
  hash?: Algorithm;
  /** Output bytes, default 32. */
  length?: number;
  provider?: Crypto;
}

function params(options: Options) {
  const { hash = "SHA-256", length = 32 } = options;
  if (!supported(hash)) throw new ValidationError("UnsupportedAlgorithm", "Expected SHA-2");
  if (!Number.isSafeInteger(length) || length < 1 || length > 0x1fffffff)
    throw new ValidationError("InvalidArgument", "Invalid output length");
  return { hash, salt: input(options.salt), bits: length * 8 };
}

/** Derive a context-specific key from high-entropy secret bytes. */
export const hkdf = (secret: Uint8Array, options: Options & { info: string | Uint8Array }) =>
  run("Kdf.hkdf", async web => {
    const { hash, salt, bits } = params(options);
    const info = input(options.info);
    const key = await web.subtle.importKey("raw", input(secret), "HKDF", false, ["deriveBits"]);
    return new Uint8Array(await web.subtle.deriveBits({ name: "HKDF", hash, salt, info }, key, bits));
  }, options.provider);

/** Derive bytes with an explicit PBKDF2 iteration count and salt. */
export const pbkdf2 = (password: string | Uint8Array, options: Options & { iterations: number }) =>
  run("Kdf.pbkdf2", async web => {
    const { hash, salt, bits } = params(options);
    const { iterations } = options;
    if (!Number.isSafeInteger(iterations) || iterations < 1 || iterations > 0x7fffffff)
      throw new ValidationError("InvalidArgument", "Invalid iteration count");
    const key = await web.subtle.importKey("raw", input(password), "PBKDF2", false, ["deriveBits"]);
    return new Uint8Array(await web.subtle.deriveBits({ name: "PBKDF2", hash, salt, iterations }, key, bits));
  }, options.provider);
