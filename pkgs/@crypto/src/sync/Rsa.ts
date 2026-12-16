/**
 * Extract RSA public components from DER. This inspects key structure only.
 * Use a cryptographic provider to import keys for signing or verification.
 *
 * Every reader returns the same {@link PublicKey} shape, so keys from different
 * containers can be compared with {@link matches}, for example to pair a private
 * key with its certificate.
 *
 * @example
 * ```ts
 * import { Rsa, X509 } from "@modus.ts/crypto/Sync";
 *
 * const key = Rsa.fromPkcs8(pkcs8Der).getOrThrow();
 * const cert = X509.parse(certificatePem).getOrThrow();
 * cert.rsa !== undefined && Rsa.matches(key, cert.rsa); // true when they belong together
 * ```
 * @module
 */
import { Result } from "modus.ts/Result";
import { equals } from "modus.ts/Bytes";
import { CryptoError } from "../CryptoError.ts";
import * as Der from "./Der.ts";
import { malformed, positive, sequence } from "./internal/asn1.ts";
import { Oid } from "./internal/oid.ts";

/**
 * RSA public components as unsigned big-endian bytes, without the DER sign padding byte.
 * Each array owns its own buffer, so it never exposes the surrounding key material.
 */
export interface PublicKey {
  /** The modulus `n`. Its length in bits is the key size. */
  readonly modulus: Uint8Array;
  /** The public exponent `e`, usually `01 00 01` (65537). */
  readonly exponent: Uint8Array;
}

function error(operation: string, cause: Der.MalformedDer) {
  return new CryptoError({ operation, kind: "InvalidKey", cause, message: cause.message });
}

function rsaAlgorithm(element: Der.Element) {
  return Result.gen(function* () {
    const [type, params] = yield* sequence(element, 1, 2);
    const oid = yield* Der.oid(type);
    if (oid !== Oid.rsaEncryption || (params && params.tag !== 5))
      return malformed(element, "Expected rsaEncryption algorithm");
    return Result.ok(undefined);
  });
}

function components(element: Der.Element, format: "public" | "private") {
  return Result.gen(function* () {
    const privateKey = format === "private";
    const fields = yield* sequence(element, privateKey ? 9 : 2);
    if (privateKey && (yield* Der.integer(fields[0])) !== 0n)
      return malformed(element, "Only two-prime RSA private keys are supported");
    const modulus = yield* positive(fields[privateKey ? 1 : 0]);
    const exponent = yield* positive(fields[privateKey ? 2 : 1]);
    for (let i = 3; i < fields.length; i++) yield* positive(fields[i]);
    // A view into a private key would expose the entire PKCS#8 buffer.
    return Result.ok({ modulus: new Uint8Array(modulus), exponent: new Uint8Array(exponent) });
  });
}

/**
 * Read a PKCS#1 RSAPublicKey or two-prime RSAPrivateKey (`BEGIN RSA PUBLIC KEY` or
 * `BEGIN RSA PRIVATE KEY` once the PEM armor is removed).
 *
 * @param bytes - DER encoding of the key.
 * @param format - Expected structure. When omitted, a two-field sequence is read as a public
 *   key and anything else as a private key. Pass it to reject the other kind.
 * @returns The public modulus and exponent, or a CryptoError with kind `InvalidKey` when the
 *   DER is malformed, the key has more than two primes, or it is not the requested format.
 * @example
 * ```ts
 * Rsa.fromPkcs1(der, "public").map(key => key.modulus.length * 8); // 2048
 * ```
 */
export function fromPkcs1(bytes: Uint8Array, format?: "public" | "private"): Result<PublicKey, CryptoError> {
  return Der.parse(bytes).flatMap(element => sequence(element, 2, 9).flatMap(fields =>
    components(element, format ?? (fields.length === 2 ? "public" : "private"))))
    .mapError(cause => error("Sync.Rsa.fromPkcs1", cause));
}

/**
 * Read the public half of an unencrypted PKCS#8 PrivateKeyInfo (`BEGIN PRIVATE KEY`).
 * The private fields are checked for structure but never returned.
 *
 * @param bytes - DER encoding of the PrivateKeyInfo. Encrypted PKCS#8 is not accepted.
 * @returns The public modulus and exponent, or a CryptoError with kind `InvalidKey` when the
 *   input is malformed or the algorithm is not `rsaEncryption` (RSA-PSS and EC keys fail).
 * @example
 * ```ts
 * const key = Rsa.fromPkcs8(bag.value).getOrThrow();
 * ```
 */
export function fromPkcs8(bytes: Uint8Array): Result<PublicKey, CryptoError> {
  return Result.gen(function* () {
    const root = yield* Der.parse(bytes);
    const [version, algorithm, key, attrs] = yield* sequence(root, 3, 4);
    if ((yield* Der.integer(version)) !== 0n || (attrs && attrs.tag !== 0xa0))
      return malformed(root, "Expected PKCS#8 PrivateKeyInfo");
    yield* rsaAlgorithm(algorithm);
    const encoded = yield* Der.octets(key);
    const inner = yield* Der.parse(encoded);
    return components(inner, "private");
  }).mapError(cause => error("Sync.Rsa.fromPkcs8", cause));
}

/**
 * Read a SubjectPublicKeyInfo containing an RSA public key (`BEGIN PUBLIC KEY`, or the
 * `spki` field of a parsed certificate).
 *
 * @param bytes - DER encoding of the SubjectPublicKeyInfo.
 * @returns The public modulus and exponent, or a CryptoError with kind `InvalidKey` when the
 *   input is malformed or the algorithm is not `rsaEncryption`.
 * @example
 * ```ts
 * const key = Rsa.fromSpki(certificate.spki).getOrThrow();
 * ```
 */
export function fromSpki(bytes: Uint8Array): Result<PublicKey, CryptoError> {
  return Result.gen(function* () {
    const root = yield* Der.parse(bytes);
    const [algorithm, bits] = yield* sequence(root, 2);
    yield* rsaAlgorithm(algorithm);
    const key = yield* Der.bitString(bits);
    if (key.unusedBits) return malformed(bits, "Expected byte-aligned RSA key");
    const inner = yield* Der.parse(key.bytes);
    return components(inner, "public");
  }).mapError(cause => error("Sync.Rsa.fromSpki", cause));
}

/**
 * Compare the public modulus and exponent, independent of container format.
 * The comparison is not constant time. It is meant for public values only.
 *
 * @returns `true` when both keys have the same modulus and exponent.
 */
export const matches = (a: PublicKey, b: PublicKey) =>
  equals(a.modulus, b.modulus) && equals(a.exponent, b.exponent);
