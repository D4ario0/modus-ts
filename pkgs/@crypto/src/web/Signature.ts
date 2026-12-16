/**
 * Sign and verify UTF-8 text or bytes with Ed25519, ECDSA, RSA-PSS or RSASSA-PKCS1-v1_5.
 *
 * RSASSA-PKCS1-v1_5 is for interoperability (JWT RS256, XML-DSig, SAML). Generated keys use
 * SHA-256. An imported key may also be bound to SHA-384, SHA-512 or, for legacy formats only,
 * SHA-1: import it with `KeyFormat.decode(…, { algorithm: { name: "RSASSA-PKCS1-v1_5", hash } })`.
 * @example
 * ```ts
 * import { Signature } from "@modus.ts/crypto";
 * const keys = (await Signature.generateKey()).getOrThrow();
 * const signature = (await Signature.sign("hello", keys.privateKey)).getOrThrow();
 * const valid = await Signature.verify("hello", signature, keys.publicKey);
 * ```
 * @module
 */
import { Result } from "modus.ts/Result";
import { fail, input, native, provide, rsa, type KeyOptions } from "../internal.ts";

/**
 * ECDSA uses P-256 and SHA-256. RSA-PSS uses SHA-256 with a 32-byte salt.
 * RSASSA-PKCS1-v1_5 uses the hash bound to the key: SHA-256 when generated here.
 */
export const Algorithm = /* @__PURE__ */ Object.freeze({
  Ed25519: "Ed25519", ECDSA: "ECDSA", RsaPss: "RSA-PSS", RsaPkcs1: "RSASSA-PKCS1-v1_5",
} as const);
export type Algorithm = typeof Algorithm[keyof typeof Algorithm];

/** Hashes accepted on an imported RSASSA-PKCS1-v1_5 key. SHA-1 is legacy interop only. */
const PKCS1_HASHES = ["SHA-1", "SHA-256", "SHA-384", "SHA-512"];

function parameters(operation: string, name: Algorithm) {
  switch (name) {
    case "Ed25519": return Result.ok({ name });
    case "ECDSA": return Result.ok({ name, namedCurve: "P-256" });
    case "RSA-PSS":
    case "RSASSA-PKCS1-v1_5": return Result.ok(rsa(name));
    default: return fail(operation, "UnsupportedAlgorithm", "Unknown signature algorithm");
  }
}

/** Generate a signing key pair. Private keys are non-extractable by default. */
export const generateKey = (algorithm: Algorithm = "Ed25519", options: KeyOptions = {}) =>
  Result.gen(async function* () {
    const web = yield* provide("Signature.generateKey", options.provider);
    const params = yield* parameters("Signature.generateKey", algorithm);
    return native("Signature.generateKey", () => web.subtle.generateKey(
      params, options.extractable ?? false, ["sign", "verify"]) as Promise<CryptoKeyPair>);
  });

function scheme(operation: string, key: CryptoKey) {
  const { name } = key.algorithm;
  switch (name) {
    case "Ed25519": return Result.ok({ name });
    case "ECDSA":
      if ((key.algorithm as EcKeyAlgorithm).namedCurve === "P-256") return Result.ok({ name, hash: "SHA-256" });
      break;
    case "RSA-PSS":
      if ((key.algorithm as RsaHashedKeyAlgorithm).hash.name === "SHA-256") return Result.ok({ name, saltLength: 32 });
      break;
    case "RSASSA-PKCS1-v1_5":
      if (PKCS1_HASHES.includes((key.algorithm as RsaHashedKeyAlgorithm).hash.name)) return Result.ok({ name });
  }
  return fail(operation, "InvalidKey", "Incompatible signature key");
}

/** Sign with a private key. ECDSA signatures use the raw r || s format. */
export const sign = (value: string | Uint8Array, key: CryptoKey, provider?: Crypto) =>
  Result.gen(async function* () {
    const web = yield* provide("Signature.sign", provider);
    const params = yield* scheme("Signature.sign", key);
    return native("Signature.sign", () => web.subtle.sign(params, key, input(value))).map(bytes => new Uint8Array(bytes));
  });

/** Verify with a public key. A signature mismatch returns Ok(false). */
export const verify = (value: string | Uint8Array, signature: Uint8Array, key: CryptoKey, provider?: Crypto) =>
  Result.gen(async function* () {
    const web = yield* provide("Signature.verify", provider);
    const params = yield* scheme("Signature.verify", key);
    return native("Signature.verify",
      () => web.subtle.verify(params, key, input(signature), input(value)));
  });
