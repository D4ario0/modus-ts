/**
 * Wrap extractable keys with AES-KW or RSA-OAEP (SHA-256). The wrapping
 * key can stay non-extractable. Both sides must agree on the key format.
 * @example
 * ```ts
 * import { Aead, KeyWrap } from "modus.ts";
 * const wrapping = (await KeyWrap.generateKey()).unwrap();
 * const key = (await Aead.generateKey({ extractable: true })).unwrap();
 * const bytes = (await KeyWrap.wrap(key, wrapping)).unwrap();
 * const restored = await KeyWrap.unwrap(bytes, wrapping, { algorithm: "AES-GCM", usages: ["decrypt"] });
 * ```
 * @module
 */
import { ValidationError, aes, checkKey, input, rsa, run, type KeyOptions, type AesSize } from "./internal.ts";
import type { ImportOptions, Format } from "./KeyFormat.ts";

/** Formats accepted by Web Crypto wrapping operations. */
export type WrapFormat = Exclude<Format, "pem">;

/** Generate a symmetric AES-KW key, defaulting to 256 bits. */
export const generateKey = (options: KeyOptions & { length?: AesSize } = {}) =>
  run("KeyWrap.generateKey", web => web.subtle.generateKey(aes("AES-KW", options.length ?? 256),
    options.extractable ?? false, ["wrapKey", "unwrapKey"]), options.provider);

/** Generate an RSA-OAEP key pair for wrapping with the public key and unwrapping with the private key. */
export const generateKeyPair = (options: KeyOptions = {}) =>
  run("KeyWrap.generateKeyPair", web => web.subtle.generateKey(rsa("RSA-OAEP"),
    options.extractable ?? false, ["wrapKey", "unwrapKey"]), options.provider);

function scheme(key: CryptoKey) {
  checkKey(key, "AES-KW", "RSA-OAEP");
  if (key.algorithm.name === "RSA-OAEP" && (key.algorithm as RsaHashedKeyAlgorithm).hash.name !== "SHA-256")
    throw new ValidationError("InvalidKey", "Expected RSA-OAEP with SHA-256");
  return key.algorithm.name;
}

/** Wrap an extractable key. The default raw format suits symmetric keys. */
export const wrap = (key: CryptoKey, wrappingKey: CryptoKey, format: WrapFormat = "raw", provider?: Crypto) =>
  run("KeyWrap.wrap", async web => new Uint8Array(await web.subtle.wrapKey(
    format, key, wrappingKey, scheme(wrappingKey))), provider);

/** Unwrap directly into a CryptoKey with the specified algorithm and usages. */
export const unwrap = (bytes: Uint8Array, wrappingKey: CryptoKey, options: ImportOptions & { format?: WrapFormat }) =>
  run("KeyWrap.unwrap", web => web.subtle.unwrapKey(options.format ?? "raw", input(bytes),
    wrappingKey, scheme(wrappingKey), options.algorithm, options.extractable ?? false, [...options.usages]),
  options.provider);
