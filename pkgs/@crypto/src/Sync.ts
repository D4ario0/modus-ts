/**
 * Synchronous cryptography on plain bytes, built on audited pure TypeScript primitives
 * (`@noble/hashes` and `@noble/ciphers`). Nothing here returns a promise or needs `crypto.subtle`,
 * so it behaves identically in browsers, Node, Workers and tests. It runs in JavaScript, so very
 * large inputs are slower than `@modus.ts/crypto/Web`, and keys are visible to your code.
 *
 * `Legacy` holds algorithms kept for existing data and protocols. Do not choose them for new designs.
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
export * as Der from "./sync/Der.ts";
export * as Hash from "./sync/Hash.ts";
export * as Mac from "./sync/Mac.ts";
export * as Kdf from "./sync/Kdf.ts";
export * as Aead from "./sync/Aead.ts";
export * as Legacy from "./sync/Legacy.ts";
export * as X509 from "./sync/X509.ts";
export * as Rsa from "./sync/Rsa.ts";
export * as Pkcs12 from "./sync/Pkcs12.ts";
