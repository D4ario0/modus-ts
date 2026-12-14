/**
 * Web Crypto utilities. Asynchronous operations return promises of Results. SecureRandom
 * operations return Results synchronously. No provider is required at import time.
 *
 * @example
 * ```ts
 * import { Result } from "modus.ts";
 * import { Mac, SecureRandom } from "modus.ts/crypto";
 *
 * const check = await Result.gen(async function* () {
 *   const nonce = yield* SecureRandom.randomBytes(32);
 *   const key = yield* Result.await(Mac.generateKey());
 *   const tag = yield* Result.await(Mac.sign(nonce, key));
 *   const verified = yield* Result.await(Mac.verify(nonce, tag, key));
 *   return Result.ok(verified);
 * });
 * ```
 * @module
 */
export { CryptoError, isCryptoError } from "./CryptoError.ts";
export * as Digest from "./Digest.ts";
export * as Mac from "./Mac.ts";
export * as SecureRandom from "./SecureRandom.ts";
export * as Aead from "./Aead.ts";
export * as Cipher from "./Cipher.ts";
export * as Kdf from "./Kdf.ts";
export * as KeyAgreement from "./KeyAgreement.ts";
export * as KeyFormat from "./KeyFormat.ts";
export * as KeyWrap from "./KeyWrap.ts";
export * as Password from "./Password.ts";
export * as Signature from "./Signature.ts";
export * as WebCrypto from "./WebCrypto.ts";
