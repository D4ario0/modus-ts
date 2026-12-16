/**
 * Node crypto with shared TypeScript readers. Cloudflare Workers may support
 * only some native APIs. Fallbacks are operation-specific. Import
 * `@modus.ts/crypto/Sync` directly to avoid Node built-ins.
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
export * as X509 from "./Crypto/X509.ts";
export * as SecureRandom from "@modus.ts/crypto/SecureRandom";
export { CryptoError, isCryptoError } from "@modus.ts/crypto/CryptoError";
export * as Pkcs12 from "./Crypto/Pkcs12.ts";
