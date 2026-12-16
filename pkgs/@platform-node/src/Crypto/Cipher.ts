/**
 * Block and authenticated ciphers on `node:crypto`: AES-CBC and 3DES-CBC (legacy, PKCS#7 padding),
 * and AES-GCM / ChaCha20-Poly1305 AEAD whose output matches `@modus.ts/crypto/Sync` `Aead`.
 *
 * @example
 * ```ts
 * const sealed = Cipher.aead("AES-GCM", key).seal("secret"); // Ok({ iv, ciphertext })
 * ```
 * @module
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { Result } from "modus.ts/Result";
import type { CryptoError } from "@modus.ts/crypto/CryptoError";
import { fail, node, plain, type Input } from "./internal.ts";

const bytes = (v: Input) => (typeof v === "string" ? new TextEncoder().encode(v) : v);

/** Encrypt and decrypt with a CBC-mode block cipher. */
export interface Cbc {
  encrypt(key: Uint8Array, iv: Uint8Array, data: Input): Result<Uint8Array<ArrayBuffer>, CryptoError>;
  decrypt(key: Uint8Array, iv: Uint8Array, data: Uint8Array): Result<Uint8Array<ArrayBuffer>, CryptoError>;
}

const cbc = (operation: string, name: (keyLength: number) => string | undefined, ivLength: number): Cbc => {
  const make = (key: Uint8Array, iv: Uint8Array) => {
    const algorithm = name(key.length);
    return !algorithm ? fail(operation, "InvalidKey", `Unsupported key length ${key.length}`)
      : iv.length !== ivLength ? fail(operation, "InvalidArgument", `IV must be ${ivLength} bytes`)
      : Result.ok(algorithm);
  };
  return {
    encrypt: (key, iv, data) => make(key, iv).map(algorithm =>
      node(`${operation}.encrypt`, () => {
        const c = createCipheriv(algorithm, key, iv);
        return plain(Buffer.concat([c.update(bytes(data)), c.final()]));
      })),
    decrypt: (key, iv, data) => make(key, iv).map(algorithm =>
      node(`${operation}.decrypt`, () => {
        const d = createDecipheriv(algorithm, key, iv);
        return plain(Buffer.concat([d.update(data), d.final()]));
      }, "DecryptionFailed")),
  };
};

/** AES-CBC with a 16, 24 or 32 byte key and a 16 byte IV. Unauthenticated: add a MAC. */
export const aesCbc: Cbc = cbc("aesCbc", n => ({ 16: "aes-128-cbc", 24: "aes-192-cbc", 32: "aes-256-cbc" })[n], 16);

/** Triple DES (EDE) in CBC mode with a 16 or 24 byte key and an 8 byte IV. Legacy. */
export const tripleDesCbc: Cbc = cbc("tripleDesCbc", n => ({ 16: "des-ede-cbc", 24: "des-ede3-cbc" })[n], 8);

/** Nonce and ciphertext with the tag appended. */
export interface Sealed { readonly iv: Uint8Array; readonly ciphertext: Uint8Array }

export type AeadAlgorithm = "AES-GCM" | "ChaCha20-Poly1305";

/** Authenticated encryption with a 32 byte key (any AES size for AES-GCM). */
export function aead(algorithm: AeadAlgorithm, key: Uint8Array) {
  const name = algorithm === "AES-GCM" ? ({ 16: "aes-128-gcm", 24: "aes-192-gcm", 32: "aes-256-gcm" })[key.length]
    : key.length === 32 ? "chacha20-poly1305" : undefined;
  const check = name ? Result.ok(name) : fail("aead", "InvalidKey", `Unsupported key length ${key.length}`);
  return {
    seal: (data: Input, options: { additionalData?: Input } = {}) => check.map(cipher =>
      node("aead.seal", () => {
        const iv = randomBytes(12);
        const c = createCipheriv(cipher as "aes-256-gcm", key, iv, { authTagLength: 16 });
        if (options.additionalData) c.setAAD(bytes(options.additionalData));
        const body = Buffer.concat([c.update(bytes(data)), c.final(), c.getAuthTag()]);
        return { iv: plain(iv), ciphertext: plain(body) } satisfies Sealed;
      })),
    open: (sealed: Sealed, options: { additionalData?: Input } = {}) =>
      sealed.iv.length !== 12 ? fail("aead.open", "InvalidArgument", "IV must be 12 bytes")
        : sealed.ciphertext.length < 16 ? fail("aead.open", "DecryptionFailed", "Ciphertext shorter than the tag")
        : check.map(cipher => node("aead.open", () => {
          const d = createDecipheriv(cipher as "aes-256-gcm", key, sealed.iv, { authTagLength: 16 });
          if (options.additionalData) d.setAAD(bytes(options.additionalData));
          d.setAuthTag(sealed.ciphertext.subarray(sealed.ciphertext.length - 16));
          return plain(Buffer.concat([d.update(sealed.ciphertext.subarray(0, -16)), d.final()]));
        }, "DecryptionFailed")),
  };
}
