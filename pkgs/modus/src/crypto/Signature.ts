/**
 * Sign and verify UTF-8 text or bytes with Ed25519, ECDSA, RSA-PSS or RSASSA-PKCS1-v1_5.
 *
 * RSASSA-PKCS1-v1_5 is for interoperability (JWT RS256, XML-DSig, SAML). Generated keys use
 * SHA-256. An imported key may also be bound to SHA-384, SHA-512 or, for legacy formats only,
 * SHA-1: import it with `KeyFormat.decode(…, { algorithm: { name: "RSASSA-PKCS1-v1_5", hash } })`.
 * @example
 * ```ts
 * import { Signature } from "modus.ts";
 * const keys = (await Signature.generateKey()).unwrap();
 * const signature = (await Signature.sign("hello", keys.privateKey)).unwrap();
 * const valid = await Signature.verify("hello", signature, keys.publicKey);
 * ```
 * @module
 */
import { input, rsa, run, ValidationError, type KeyOptions } from "./internal.ts";

/**
 * ECDSA uses P-256 and SHA-256. RSA-PSS uses SHA-256 with a 32-byte salt.
 * RSASSA-PKCS1-v1_5 uses the hash bound to the key: SHA-256 when generated here.
 */
export const Algorithm = Object.freeze({
  Ed25519: "Ed25519", ECDSA: "ECDSA", RsaPss: "RSA-PSS", RsaPkcs1: "RSASSA-PKCS1-v1_5",
} as const);
export type Algorithm = typeof Algorithm[keyof typeof Algorithm];

/** Hashes accepted on an imported RSASSA-PKCS1-v1_5 key. SHA-1 is legacy interop only. */
const PKCS1_HASHES = ["SHA-1", "SHA-256", "SHA-384", "SHA-512"];

function parameters(name: Algorithm) {
  switch (name) {
    case "Ed25519": return { name };
    case "ECDSA": return { name, namedCurve: "P-256" };
    case "RSA-PSS":
    case "RSASSA-PKCS1-v1_5": return rsa(name);
    default: throw new ValidationError("UnsupportedAlgorithm", "Unknown signature algorithm");
  }
}

/** Generate a signing key pair. Private keys are non-extractable by default. */
export const generateKey = (algorithm: Algorithm = "Ed25519", options: KeyOptions = {}) =>
  run("Signature.generateKey", web => web.subtle.generateKey(parameters(algorithm),
    options.extractable ?? false, ["sign", "verify"]) as Promise<CryptoKeyPair>, options.provider);

function scheme(key: CryptoKey) {
  const { name } = key.algorithm;
  switch (name) {
    case "Ed25519": return { name };
    case "ECDSA":
      if ((key.algorithm as EcKeyAlgorithm).namedCurve === "P-256") return { name, hash: "SHA-256" };
      break;
    case "RSA-PSS":
      if ((key.algorithm as RsaHashedKeyAlgorithm).hash.name === "SHA-256") return { name, saltLength: 32 };
      break;
    case "RSASSA-PKCS1-v1_5":
      if (PKCS1_HASHES.includes((key.algorithm as RsaHashedKeyAlgorithm).hash.name)) return { name };
  }
  throw new ValidationError("InvalidKey", "Incompatible signature key");
}

/** Sign with a private key. ECDSA signatures use the raw r || s format. */
export const sign = (value: string | Uint8Array, key: CryptoKey, provider?: Crypto) =>
  run("Signature.sign", async web => new Uint8Array(await web.subtle.sign(scheme(key), key, input(value))), provider);

/** Verify with a public key. A signature mismatch returns Ok(false). */
export const verify = (value: string | Uint8Array, signature: Uint8Array, key: CryptoKey, provider?: Crypto) =>
  run("Signature.verify", web => web.subtle.verify(scheme(key), key, input(signature), input(value)), provider);
