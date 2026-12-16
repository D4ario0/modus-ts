/**
 * Wrap extractable keys with AES-KW or RSA-OAEP (SHA-256). The wrapping
 * key can stay non-extractable. Both sides must agree on the key format.
 * @example
 * ```ts
 * import { Aead, KeyWrap } from "@modus.ts/crypto";
 * const wrapping = (await KeyWrap.generateKey()).getOrThrow();
 * const key = (await Aead.generateKey({ extractable: true })).getOrThrow();
 * const bytes = (await KeyWrap.wrap(key, wrapping)).getOrThrow();
 * const restored = await KeyWrap.unwrap(bytes, wrapping, { algorithm: "AES-GCM", usages: ["decrypt"] });
 * ```
 * @module
 */
import { Result } from "modus.ts/Result";
import { aes, checkKey, fail, input, native, provide, rsa, type KeyOptions, type AesSize } from "../internal.ts";
import type { ImportOptions, Format } from "./KeyFormat.ts";

/** Formats accepted by Web Crypto wrapping operations. */
export type WrapFormat = Exclude<Format, "pem">;

/** Generate a symmetric AES-KW key, defaulting to 256 bits. */
export const generateKey = (options: KeyOptions & { length?: AesSize } = {}) =>
  Result.gen(async function* () {
    const web = yield* provide("KeyWrap.generateKey", options.provider);
    const params = yield* aes("KeyWrap.generateKey", "AES-KW", options.length ?? 256);
    return native("KeyWrap.generateKey", () => web.subtle.generateKey(
      params, options.extractable ?? false, ["wrapKey", "unwrapKey"]) as Promise<CryptoKey>);
  });

/** Generate an RSA-OAEP key pair for wrapping with the public key and unwrapping with the private key. */
export const generateKeyPair = (options: KeyOptions = {}) =>
  provide("KeyWrap.generateKeyPair", options.provider).map(web => native("KeyWrap.generateKeyPair", () =>
    web.subtle.generateKey(rsa("RSA-OAEP"), options.extractable ?? false, ["wrapKey", "unwrapKey"]) as Promise<CryptoKeyPair>));

function scheme(operation: string, key: CryptoKey) {
  return Result.gen(function* () {
    yield* checkKey(operation, key, "AES-KW", "RSA-OAEP");
    if (key.algorithm.name === "RSA-OAEP" && (key.algorithm as RsaHashedKeyAlgorithm).hash.name !== "SHA-256") {
      return fail(operation, "InvalidKey", "Expected RSA-OAEP with SHA-256");
    }
    return Result.ok(key.algorithm.name);
  });
}

/** Wrap an extractable key. The default raw format suits symmetric keys. */
export const wrap = (key: CryptoKey, wrappingKey: CryptoKey, format: WrapFormat = "raw", provider?: Crypto) =>
  Result.gen(async function* () {
    const web = yield* provide("KeyWrap.wrap", provider);
    const name = yield* scheme("KeyWrap.wrap", wrappingKey);
    return native("KeyWrap.wrap", () => web.subtle.wrapKey(format, key, wrappingKey, name)).map(bytes => new Uint8Array(bytes));
  });

/** Unwrap directly into a CryptoKey with the specified algorithm and usages. */
export const unwrap = (bytes: Uint8Array, wrappingKey: CryptoKey, options: ImportOptions & { format?: WrapFormat }) =>
  Result.gen(async function* () {
    const web = yield* provide("KeyWrap.unwrap", options.provider);
    const name = yield* scheme("KeyWrap.unwrap", wrappingKey);
    return native("KeyWrap.unwrap", () => web.subtle.unwrapKey(
      options.format ?? "raw", input(bytes), wrappingKey, name, options.algorithm,
      options.extractable ?? false, [...options.usages]));
  });
