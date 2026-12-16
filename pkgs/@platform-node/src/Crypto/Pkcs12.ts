/** Authenticated PFX import with native AES and legacy 3DES decryption. @module */
import { Cipher as Legacy } from "@modus.ts/crypto/Legacy";
import * as crypto from "node:crypto";
import { makeIdentity, type NativeParser } from "./internalIdentity.ts";
import { reader } from "@modus.ts/crypto/internal/pkcs12";
import { aesCbc, tripleDesCbc } from "./Cipher.ts";
import { pbkdf2 } from "./Kdf.ts";

export type { Bag, Contents } from "@modus.ts/crypto/internal/pkcs12";

// Some Workers runtimes expose node:crypto without OpenSSL's legacy ciphers.
// Choose the implementation before decryption, never retry on a padding error.
function hasCipher(name: string) {
  try {
    return crypto.getCiphers().some(cipher => cipher.toLowerCase() === name);
  } catch {
    return false;
  }
}

/**
 * Read all PKCS#8 and X.509 bags without selecting or trusting a certificate.
 * Uses the Sync reader with native PBKDF2 and CBC decryption. This preserves
 * bag attributes and works on runtimes without Node 26.10's `parsePKCS12`.
 * RC2 and unavailable 3DES use the portable implementation.
 */
export const parse = reader({
  aes: aesCbc.decrypt,
  tripleDes: (key, iv, data) => hasCipher(key.length === 16 ? "des-ede-cbc" : "des-ede3-cbc")
    ? tripleDesCbc.decrypt(key, iv, data)
    : Legacy.tripleDesCbc(key, iv).flatMap(box => box.decrypt(data)),
  pbkdf2,
});

export type { IdentityOptions } from "./internalIdentity.ts";
export { selectIdentity, type Identity } from "@modus.ts/crypto/internal/pkcs12";

/**
 * Find a unique RSA document signer valid at the supplied Unix second.
 * By default inspect all bags. For trusted single-key files with known derivation
 * costs, opt into Node's first-key parser when available. Never retry failures.
 * Certificate trust and revocation checks are the caller's responsibility.
 */
export const identity = makeIdentity(parse, (crypto as { parsePKCS12?: NativeParser }).parsePKCS12);
