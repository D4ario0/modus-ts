/** Authenticated PFX import with native AES and legacy 3DES decryption. @module */
import * as crypto from "node:crypto";
import { makeIdentity, type NativeParser } from "./internalIdentity.ts";
import { reader } from "@modus.ts/pki/internal/pkcs12";
import { aesCbc } from "../Crypto/Cipher.ts";
import { cbc } from "../Crypto/internal.ts";
import { pbkdf2 } from "../Crypto/Kdf.ts";

export type { Bag, Contents } from "@modus.ts/pki/internal/pkcs12";

// Native 3DES for old keystores only. Not exported: new code has no reason to choose 3DES.
const tripleDesCbc = /* @__PURE__ */ cbc("Pkcs12.tripleDesCbc", n => ({ 16: "des-ede-cbc", 24: "des-ede3-cbc" })[n], 8);

// Some Workers runtimes expose node:crypto without OpenSSL's legacy ciphers.
// Choose the implementation before decryption, never retry on a padding error.
function hasCiphers(...names: string[]) {
  try {
    const available = new Set(crypto.getCiphers().map(cipher => cipher.toLowerCase()));
    return names.every(name => available.has(name));
  } catch {
    return false;
  }
}

/**
 * Read all PKCS#8 and X.509 bags without selecting or trusting a certificate.
 * Uses the `@modus.ts/pki` reader with native PBKDF2 and CBC decryption. This preserves
 * bag attributes and works on runtimes without Node 26.10's `parsePKCS12`.
 * RC2 and unavailable 3DES use the portable implementation.
 * @category parsing
 */
export const parse = /* @__PURE__ */ (() => reader({
  aes: aesCbc.decrypt,
  // Without native 3DES the shared reader falls back to its portable implementation.
  tripleDes: hasCiphers("des-ede-cbc", "des-ede3-cbc") ? tripleDesCbc.decrypt : undefined,
  pbkdf2,
}))();

export type { IdentityOptions } from "./internalIdentity.ts";
export { selectIdentity, type Identity } from "@modus.ts/pki/internal/pkcs12";

/**
 * Find a unique RSA, EC or Ed25519 document signer valid at the supplied Unix second.
 * By default inspect all bags. For trusted single-key files with known derivation
 * costs, opt into Node's first-key parser when available. Never retry failures.
 * Certificate trust and revocation checks are the caller's responsibility.
 * @category selection
 */
export const identity = /* @__PURE__ */ (() => makeIdentity(parse, (crypto as { parsePKCS12?: NativeParser }).parsePKCS12))();
