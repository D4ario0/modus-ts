/**
 * Use Web Crypto for asynchronous cryptography and {@link SecureRandom} for random bytes and identifiers.
 * For synchronous primitives on raw bytes, import `@modus.ts/crypto/Sync`.
 *
 * - {@link Hash} computes message digests.
 * - {@link Mac} authenticates messages with HMAC.
 * - {@link Aead} encrypts and authenticates with AES-GCM.
 * - {@link Cipher} supports older AES-CTR and AES-CBC protocols.
 * - {@link Kdf} derives keys from secrets or passwords.
 * - {@link Password} creates and verifies salted password records.
 * - {@link Signature} signs and verifies messages with asymmetric keys.
 * - {@link KeyAgreement} establishes shared secrets.
 * - {@link KeyFormat} imports and exports keys.
 * - {@link KeyWrap} protects keys for transport.
 *
 * @example
 * ```ts
 * import { Hash, SecureRandom } from "@modus.ts/crypto";
 *
 * const digest = await Hash.digest("hello");
 * const id = SecureRandom.uuidV4();
 * ```
 * @module
 */
export * from "./Web.ts";
export { CryptoError, isCryptoError } from "./CryptoError.ts";
export * as SecureRandom from "./SecureRandom.ts";
