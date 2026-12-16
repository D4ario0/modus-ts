/**
 * Hashes that are broken or weak by modern standards, kept for existing data and protocols such as
 * Git object ids, XML signatures and old checksums. Do not choose them for new designs. HMAC, HKDF
 * and PBKDF2 over SHA-1 still work through `Sync.Mac` and `Sync.Kdf`, because they accept any {@link Hasher}.
 *
 * @example
 * ```ts
 * import { Legacy, Mac } from "@modus.ts/crypto/Sync";
 *
 * Legacy.Hash.sha1("abc");                      // a9993e36…
 * Mac.hmac(Legacy.Hash.sha1, key, "message");   // HMAC-SHA1
 * ```
 * @module
 */
import { md5 as nobleMd5, ripemd160 as nobleRipemd160, sha1 as nobleSha1 } from "@noble/hashes/legacy.js";
import { hasher, type Hasher } from "../Hash.ts";

/** SHA-1, 20 bytes. Not collision resistant. */
export const sha1: Hasher = /* @__PURE__ */ hasher(nobleSha1);
/** MD5, 16 bytes. Broken. Only for checksums that existing formats require. */
export const md5: Hasher = /* @__PURE__ */ hasher(nobleMd5);
/** RIPEMD-160, 20 bytes. Used by Bitcoin addresses and some old PGP keys. */
export const ripemd160: Hasher = /* @__PURE__ */ hasher(nobleRipemd160);
