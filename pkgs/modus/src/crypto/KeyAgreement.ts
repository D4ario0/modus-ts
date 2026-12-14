/**
 * Establish a shared secret with X25519 or ECDH on P-256. Authenticate the
 * peer public key separately and derive application keys with Kdf.hkdf.
 * @example
 * ```ts
 * import { KeyAgreement } from "modus-ts";
 * const alice = (await KeyAgreement.generateKey()).unwrap();
 * const bob = (await KeyAgreement.generateKey()).unwrap();
 * const secret = await KeyAgreement.derive(alice.privateKey, bob.publicKey);
 * ```
 * @module
 */
import { checkKey, run, ValidationError, type KeyOptions } from "./internal.ts";

/** Supported agreement algorithms. */
export const Algorithm = Object.freeze({ X25519: "X25519", ECDH: "ECDH" } as const);
export type Algorithm = typeof Algorithm[keyof typeof Algorithm];

/** Generate a key pair for deriving shared secrets. */
export const generateKey = (algorithm: Algorithm = "X25519", options: KeyOptions = {}) =>
  run("KeyAgreement.generateKey", web => {
    if (algorithm !== "ECDH" && algorithm !== "X25519")
      throw new ValidationError("UnsupportedAlgorithm", "Unknown key agreement algorithm");
    const params = algorithm === "ECDH" ? { name: algorithm, namedCurve: "P-256" } : { name: algorithm };
    return web.subtle.generateKey(params, options.extractable ?? false, ["deriveBits"]) as Promise<CryptoKeyPair>;
  }, options.provider);

/** Derive 32 bytes using the local private key and the peer's public key. */
export const derive = (privateKey: CryptoKey, publicKey: CryptoKey, provider?: Crypto) =>
  run("KeyAgreement.derive", async web => {
    checkKey(privateKey, "X25519", "ECDH");
    const { name } = privateKey.algorithm;
    checkKey(publicKey, name);
    if (name === "ECDH" && (privateKey.algorithm as EcKeyAlgorithm).namedCurve !== "P-256")
      throw new ValidationError("InvalidKey", "Expected P-256");
    const params = { name, public: publicKey };
    return new Uint8Array(await web.subtle.deriveBits(params, privateKey, 256));
  }, provider);
