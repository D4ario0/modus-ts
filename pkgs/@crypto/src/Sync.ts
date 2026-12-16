/**
 * Hash, authenticate, encrypt and sign data or derive keys synchronously with raw bytes.
 * These operations run on the calling thread and expose key material to JavaScript.
 * For large inputs or non-extractable keys, use Web Crypto via `@modus.ts/crypto`.
 *
 * Use {@link Legacy} only for existing formats and protocols.
 *
 * @example
 * ```ts
 * import { Hash, Mac } from "@modus.ts/crypto/Sync";
 *
 * const key = crypto.getRandomValues(new Uint8Array(32));
 * const tag = Mac.hmac(Hash.sha256, key, "message");
 * Mac.verify(Hash.sha256, key, "changed", tag); // false
 * ```
 * @module
 */
export * as Hash from "./sync/Hash.ts";
export * as Mac from "./sync/Mac.ts";
export * as Kdf from "./sync/Kdf.ts";
export * as Aead from "./sync/Aead.ts";
export * as Signature from "./sync/Signature.ts";
export * as KeyAgreement from "./sync/KeyAgreement.ts";
export * as Legacy from "./sync/Legacy.ts";
