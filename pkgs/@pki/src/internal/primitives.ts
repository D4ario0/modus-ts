/** The `@modus.ts/crypto` primitives the PKI readers build on. @internal */
import { Hash, Kdf, KeyAgreement, Legacy, Mac, Signature } from "@modus.ts/crypto/Sync";

export const hmac = Mac.hmac;

export type Hasher = Hash.Hasher;
export const sha256: Hasher = Hash.sha256;
export const sha384: Hasher = Hash.sha384;
export const sha512: Hasher = Hash.sha512;
export const sha1: Hasher = Legacy.Hash.sha1;
export const verify = Mac.verify;
export const pbkdf2 = Kdf.pbkdf2;
export const aesCbc = Legacy.Cipher.aesCbc;
export { uncompressedPoint } from "@modus.ts/crypto/internal/curves";
export { randomBytes } from "@modus.ts/crypto/SecureRandom";
export { KeyAgreement, Signature };
