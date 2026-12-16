/**
 * Hashes that are broken or weak by modern standards, kept for existing data and protocols such as
 * Git object ids, XML signatures and old checksums. Do not choose them for new designs. HMAC, HKDF
 * and PBKDF2 over SHA-1 still work through `Sync.Mac` and `Sync.Kdf`, because they accept any {@link Hasher}.
 *
 * @example
 * ```ts
 * import { Legacy } from "@modus.ts/crypto/Sync";
 *
 * Legacy.Hash.sha1("abc").toHex(); // "a9993e364706816aba3e25717850c26c9cd0d89d"
 * ```
 * @module
 */
import { md5 as nobleMd5, ripemd160 as nobleRipemd160, sha1 as nobleSha1 } from "@noble/hashes/legacy.js";
import { hasher, type Hasher } from "../Hash.ts";

/**
 * Compute a 20-byte SHA-1 digest. Use only for legacy formats.
 * @category hashing
 */
export const sha1: Hasher = /* @__PURE__ */ hasher(nobleSha1);
/**
 * Compute a 16-byte MD5 digest. Use only for legacy formats.
 * @category hashing
 */
export const md5: Hasher = /* @__PURE__ */ hasher(nobleMd5);
/**
 * Compute a 20-byte RIPEMD-160 digest. Use only for legacy formats.
 * @category hashing
 */
export const ripemd160: Hasher = /* @__PURE__ */ hasher(nobleRipemd160);
