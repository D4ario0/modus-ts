/**
 * Read legacy checksums with {@link Hash} and handle AES-CBC data with {@link Cipher}. Do not choose them for new designs.
 *
 *
 * @example
 * ```ts
 * import { Legacy } from "@modus.ts/crypto/Sync";
 *
 * Legacy.Hash.sha1("abc").length; // 20
 * ```
 * @module
 */
export * as Hash from "./legacy/Hash.ts";
export * as Cipher from "./legacy/Cipher.ts";
