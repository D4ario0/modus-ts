/**
 * Unauthenticated AES-CTR and AES-CBC for protocol compatibility. Prefer Aead
 * for new applications. Authenticate the IV and ciphertext independently before
 * decrypting. Never reuse a counter block with the same CTR key.
 * @module
 */
import { aes, checkKey, input, run, ValidationError, type KeyOptions, type AesSize } from "./internal.ts";

/** Supported unauthenticated AES modes. */
export const Algorithm = Object.freeze({ AesCtr: "AES-CTR", AesCbc: "AES-CBC" } as const);
export type Algorithm = typeof Algorithm[keyof typeof Algorithm];

/** Generate a mode-specific key. Defaults to 256 bits. */
export const generateKey = (algorithm: Algorithm, options: KeyOptions & { length?: AesSize } = {}) =>
  run("Cipher.generateKey", web => {
    if (algorithm !== "AES-CTR" && algorithm !== "AES-CBC")
      throw new ValidationError("UnsupportedAlgorithm", "Expected AES-CTR or AES-CBC");
    return web.subtle.generateKey(aes(algorithm, options.length ?? 256),
      options.extractable ?? false, ["encrypt", "decrypt"]);
  }, options.provider);

/** Use a fresh unpredictable IV for CBC or a unique initial counter for CTR. */
export interface Options {
  iv: Uint8Array;
  /** Number of low-order counter bits for CTR. Defaults to 64. */
  counterLength?: number;
  provider?: Crypto;
}

function parameters(key: CryptoKey, options: Options) {
  checkKey(key, "AES-CBC", "AES-CTR");
  const { name } = key.algorithm;
  const iv = input(options.iv);
  if (iv.length !== 16) throw new ValidationError("InvalidArgument", "Expected a 16-byte IV");
  if (name === "AES-CBC") return { name, iv };
  const length = options.counterLength ?? 64;
  if (!Number.isInteger(length) || length < 1 || length > 128)
    throw new ValidationError("InvalidArgument", "Invalid counter length");
  return { name, counter: iv, length };
}

/** Encrypt bytes using the key's mode. CBC applies PKCS#7 padding. */
export const encrypt = (value: string | Uint8Array, key: CryptoKey, options: Options) =>
  run("Cipher.encrypt", async web => new Uint8Array(await web.subtle.encrypt(
    parameters(key, options), key, input(value))), options.provider);

/** Decrypt previously authenticated bytes using the original IV and counter settings. */
export const decrypt = (value: Uint8Array, key: CryptoKey, options: Options) =>
  run("Cipher.decrypt", async web => new Uint8Array(await web.subtle.decrypt(
    parameters(key, options), key, input(value))), options.provider);
