/**
 * Verify a password-protected PFX and extract its key and certificate bags.
 * Supports PBES2 with AES or 3DES and legacy SHA-1 PBE with 3DES or RC2.
 *
 * The MAC is checked before any bag is parsed or decrypted. Inputs are limited to 16 MiB and
 * key derivation to 2,000,000 iterations, so an untrusted file cannot stall the thread forever.
 * This runs in pure TypeScript. `@modus.ts/platform-node` offers the same API with native ciphers.
 *
 * @example
 * ```ts
 * import { Pkcs12 } from "@modus.ts/crypto/Sync";
 *
 * const signer = Pkcs12.identity(pfx, "password", Date.now() / 1000).getOrThrow();
 * signer.privateKeyPkcs8; // import with your signing provider
 * signer.certificateDer;  // embed in the signature
 * ```
 * @module
 */
import { identityReader, reader } from "./internal/pkcs12.ts";
import { aesCbc } from "./legacy/Cipher.ts";
import { sha1 } from "./legacy/Hash.ts";
import { sha256 } from "./Hash.ts";
import { pbkdf2 } from "./Kdf.ts";

export type { Bag, Contents } from "./internal/pkcs12.ts";

/**
 * Read every private key and certificate in a PFX, without selecting or trusting one.
 * Authenticate before decrypting. Returned key bytes belong to the caller: zero them when done.
 *
 * @param bytes - The DER or BER encoded PFX. It is not modified.
 * @param password - The integrity and privacy password. `null` derives keys with no password
 *   at all, which differs from the empty string.
 * @returns Key bags as unencrypted PKCS#8 and certificate bags as DER, with their friendly
 *   names and local key ids. Fails with `IntegrityFailed` for a wrong password or damaged file,
 *   `UnsupportedAlgorithm` for unknown encryption, and `InvalidArgument` for malformed or
 *   oversized input.
 * @example
 * ```ts
 * const { keys, certificates } = Pkcs12.parse(pfx, "password").getOrThrow();
 * ```
 */
export const parse = reader({
  aes: (key, iv, data) => aesCbc(key, iv).flatMap(cipher => cipher.decrypt(data)),
  pbkdf2: (hash, password, options) => pbkdf2(hash === "SHA-1" ? sha1 : sha256, password, options),
});

export { selectIdentity, type Identity } from "./internal/identity.ts";

/**
 * Authenticate and select a unique RSA signing identity at the supplied Unix second.
 * A certificate qualifies when its RSA key matches a key bag and its KeyUsage allows signing.
 * All private keys read from the file are zeroed after selection. Chain trust and revocation
 * are still the caller's responsibility.
 *
 * @param bytes - The PFX bytes.
 * @param password - The PFX password.
 * @param now - Unix seconds at which the certificate must be valid, e.g. `Date.now() / 1000`.
 * @returns The private key, certificate and certificate details. Fails with `InvalidKey` when
 *   there is no RSA key, `InvalidCertificate` when no single valid signing certificate matches,
 *   and the errors of {@link parse} otherwise.
 */
export const identity = identityReader(parse);
