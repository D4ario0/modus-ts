/**
 * Node crypto primitives on `node:crypto`. Cloudflare Workers may support
 * only some native APIs. Import `@modus.ts/crypto/Sync` directly to avoid
 * Node built-ins. Certificates and PKCS#12 keystores are in `@modus.ts/node/Pki`.
 *
 * Fallible operations return a `Result` with a `CryptoError`. Text is UTF-8. Binary results are plain
 * `Uint8Array`s.
 *
 * @example
 * ```ts
 * import { Hash, Mac } from "@modus.ts/node/Crypto";
 *
 * Hash.digest("SHA-256", "abc").map(bytes => bytes.toHex());
 * Mac.hmac("SHA-256", key, "payload");
 * ```
 * @module
 */
export * as Hash from "./Crypto/Hash.ts";
export * as Mac from "./Crypto/Mac.ts";
export * as Kdf from "./Crypto/Kdf.ts";
export * as Cipher from "./Crypto/Cipher.ts";
export * as Rsa from "./Crypto/Rsa.ts";
export * as SecureRandom from "@modus.ts/crypto/SecureRandom";
export { CryptoError, isCryptoError } from "@modus.ts/crypto/CryptoError";
