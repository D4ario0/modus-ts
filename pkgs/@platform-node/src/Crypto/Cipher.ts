/**
 * Block and authenticated ciphers on `node:crypto`: AES-CBC (PKCS#7 padding)
 * and AES-GCM / ChaCha20-Poly1305 AEAD whose output matches `@modus.ts/crypto/Sync` `Aead`.
 *
 * @example
 * ```ts
 * import { Cipher } from "@modus.ts/node/Crypto";
 * import { randomBytes } from "node:crypto";
 *
 * const sealed = Cipher.aead("AES-GCM", randomBytes(32)).seal("secret");
 * ```
 * @module
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { Result } from "modus.ts/Result";
import type { CryptoError } from "@modus.ts/crypto/CryptoError";
import { bytes, cbc, fail, node, plain, type Cbc, type Input } from "./internal.ts";

export type { Cbc };

/**
 * AES-CBC with a 16, 24 or 32 byte key and a 16 byte IV. Unauthenticated: add a MAC.
 * @category encryption
 */
export const aesCbc: Cbc = /* @__PURE__ */ cbc("aesCbc", n => ({ 16: "aes-128-cbc", 24: "aes-192-cbc", 32: "aes-256-cbc" })[n], 16);


/** Nonce and ciphertext with the tag appended. */
export interface Sealed { readonly iv: Uint8Array; readonly ciphertext: Uint8Array }

export type AeadAlgorithm = "AES-GCM" | "ChaCha20-Poly1305";

/**
 * Create an authenticated cipher. AES-GCM accepts 16, 24 or 32 bytes; ChaCha20-Poly1305 requires 32.
 * @returns A cipher whose `seal` and `open` operations report invalid key lengths as `InvalidKey`.
 * @category encryption
 */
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
