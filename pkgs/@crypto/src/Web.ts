/**
 * Cryptography on the platform's Web Crypto API. Every operation returns a promise of a `Result`.
 * Keys are `CryptoKey` objects, which can be non-extractable so the secret never enters
 * JavaScript. Native code runs the work, which makes large payloads and password hashing fast.
 *
 * Web Crypto only offers what the platform implements. For SHA-3, BLAKE, ChaCha, scrypt or plain
 * byte keys, use `@modus.ts/crypto/Sync`.
 *
 * @example
 * ```ts
 * import { Aead, Hash } from "@modus.ts/crypto";
 *
 * const digest = (await Hash.digest(bigPayload)).getOrThrow();
 * const key = (await Aead.generateKey()).getOrThrow();
 * const sealed = (await Aead.encrypt("hello", key)).getOrThrow();
 * ```
 * @module
 */
export * as Hash from "./web/Hash.ts";
export * as Mac from "./web/Mac.ts";
export * as Aead from "./web/Aead.ts";
export * as Cipher from "./web/Cipher.ts";
export * as Kdf from "./web/Kdf.ts";
export * as Password from "./web/Password.ts";
export * as Signature from "./web/Signature.ts";
export * as KeyAgreement from "./web/KeyAgreement.ts";
export * as KeyFormat from "./web/KeyFormat.ts";
export * as KeyWrap from "./web/KeyWrap.ts";
