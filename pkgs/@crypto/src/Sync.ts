/**
 * Synchronous cryptography on plain bytes, built on audited pure TypeScript primitives
 * (`@noble/hashes`, `@noble/ciphers` and `@noble/curves`). Nothing here returns a promise or needs `crypto.subtle`,
 * so it behaves identically in browsers, Node, Workers and tests. It runs in JavaScript, so very
 * large inputs are slower than the Web Crypto operations in `@modus.ts/crypto`, and keys are visible to your code.
 *
 * `Legacy` holds algorithms kept for existing data and protocols. Do not choose them for new designs.
 * Certificates, PKCS#12 keystores and DER parsing live in `@modus.ts/pki`.
 *
 * @example
 * ```ts
 * import { Aead, Hash, Mac } from "@modus.ts/crypto/Sync";
 *
 * Hash.sha256("hello");                          // Uint8Array, no await
 * Mac.hmac(Hash.sha256, key, "message");         // HMAC-SHA256
 * const sealed = Aead.make("XChaCha20-Poly1305", key)
 *   .flatMap(box => box.seal("hi"));             // Result<Sealed, CryptoError>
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
