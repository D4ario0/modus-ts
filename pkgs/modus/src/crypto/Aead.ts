/**
 * Authenticated encryption with AES-GCM. Each encryption draws a fresh 12-byte
 * IV. Store it alongside the ciphertext, which includes the 16-byte tag.
 * @example
 * ```ts
 * import { Aead } from "modus.ts";
 * const key = (await Aead.generateKey()).unwrap();
 * const sealed = (await Aead.encrypt("hello", key, { additionalData: "v1" })).unwrap();
 * const opened = await Aead.decrypt(sealed, key, { additionalData: "v1" });
 * ```
 * @module
 */
import { aes, input, run, ValidationError, type AesSize, type KeyOptions } from "./internal.ts";

/** Binary values needed to open an AES-GCM message. */
export interface Sealed {
  iv: Uint8Array;
  ciphertext: Uint8Array;
}

/** Additional data is authenticated but remains outside the ciphertext. */
export interface Options {
  additionalData?: string | Uint8Array;
  provider?: Crypto;
}

/** Create an AES-GCM key. Defaults to 256 bits and non-extractable. */
export const generateKey = (options: KeyOptions & { length?: AesSize } = {}) =>
  run("Aead.generateKey", web => web.subtle.generateKey(aes("AES-GCM", options.length ?? 256),
    options.extractable ?? false, ["encrypt", "decrypt"]), options.provider);

/** Import 16, 24 or 32 raw key bytes. */
export const key = (bytes: Uint8Array, options: KeyOptions = {}) =>
  run("Aead.key", web => web.subtle.importKey("raw", input(bytes), "AES-GCM",
    options.extractable ?? false, ["encrypt", "decrypt"]), options.provider);

function parameters(iv: Uint8Array, options: Options) {
  if (iv.length !== 12) throw new ValidationError("InvalidArgument", "Expected a 12-byte IV");
  return { name: "AES-GCM", iv: input(iv), tagLength: 128, additionalData: input(options.additionalData ?? "") };
}

/** Encrypt UTF-8 text or bytes with a fresh IV. */
export const encrypt = (value: string | Uint8Array, key: CryptoKey, options: Options = {}) =>
  run("Aead.encrypt", async web => {
    const iv = web.getRandomValues(new Uint8Array(12));
    const data = await web.subtle.encrypt(parameters(iv, options), key, input(value));
    return { iv, ciphertext: new Uint8Array(data) };
  }, options.provider);

/** Verify the tag and return plaintext bytes. Supply the same additional data as for encryption. */
export const decrypt = (sealed: Sealed, key: CryptoKey, options: Options = {}) =>
  run("Aead.decrypt", async web => new Uint8Array(await web.subtle.decrypt(
    parameters(sealed.iv, options), key, input(sealed.ciphertext))), options.provider);
