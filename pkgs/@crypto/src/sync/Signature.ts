/**
 * Synchronous signatures with Ed25519 and ECDSA on P-256, P-384 and P-521, on audited pure
 * TypeScript (`@noble/curves`). Keys are plain bytes, so this runs the same in browsers, Workers,
 * Node and tests. For RSA, use the Web Crypto `Signature` from `@modus.ts/crypto`.
 *
 * Signatures interoperate with Web Crypto, OpenSSL and Node in both directions. Signing is
 * deterministic (RFC 8032 for Ed25519, RFC 6979 for ECDSA) and ECDSA signatures are low-S.
 * Verification accepts high-S ECDSA signatures, which OpenSSL and Web Crypto produce, and checks
 * Ed25519 strictly as RFC 8032 requires.
 *
 * @example
 * ```ts
 * import { Signature } from "@modus.ts/crypto/Sync";
 *
 * const { privateKey, publicKey } = Signature.generateKey("Ed25519").getOrThrow();
 * const signature = Signature.sign("Ed25519", privateKey, "hello").getOrThrow();
 * Signature.verify("Ed25519", publicKey, "hello", signature); // Ok(true)
 * ```
 * @module
 */
import { ed25519 } from "@noble/curves/ed25519.js";
import * as Obj from "modus.ts/Obj";
import { Result } from "modus.ts/Result";
import type { CryptoError } from "../CryptoError.ts";
import { fail } from "../internal.ts";
import { bytes, sha256, sha384, sha512, type Input } from "./Hash.ts";
import { attempt, bytes32, nist, nistPrivate, nistPublic, provider, type KeyPair, type NistCurve } from "./internal/curves.ts";

export type { KeyPair };

/** Supported signature algorithms. */
export type Algorithm = "Ed25519" | "ECDSA-P256" | "ECDSA-P384" | "ECDSA-P521";

/** Message digests for ECDSA. */
export type Hash = "SHA-256" | "SHA-384" | "SHA-512";

/** ECDSA options. Ed25519 has no options and rejects them. */
export interface Options {
  /**
   * Digest of the message. Defaults to the curve's own: SHA-256 for P-256, SHA-384 for P-384 and
   * SHA-512 for P-521. Certificates may pair them differently, such as P-256 with SHA-384.
   */
  readonly hash?: Hash;
  /** `"raw"` r ‖ s, the Web Crypto and JOSE format (default), or `"der"`, the X.509 and CMS format. */
  readonly format?: "raw" | "der";
}

const curves: Record<Exclude<Algorithm, "Ed25519">, NistCurve> = {
  "ECDSA-P256": "P-256", "ECDSA-P384": "P-384", "ECDSA-P521": "P-521",
};
const digests = { "SHA-256": sha256, "SHA-384": sha384, "SHA-512": sha512 } as const;

type Resolved =
  | { readonly kind: "ed25519" }
  | { readonly kind: "ecdsa"; readonly curve: (typeof nist)[NistCurve]["curve"]; readonly digest: (data: Input) => Uint8Array; readonly der: boolean };

function resolve(operation: string, algorithm: Algorithm, options: Options = {}): Result<Resolved, CryptoError> {
  if (algorithm === "Ed25519") {
    return options.hash === undefined && options.format === undefined
      ? Result.ok({ kind: "ed25519" })
      : fail(operation, "InvalidArgument", "Ed25519 has no hash or format options");
  }
  if (!Obj.has(curves, algorithm)) return fail(operation, "UnsupportedAlgorithm", "Unknown signature algorithm");
  const { curve, hash: standard } = nist[curves[algorithm]];
  const hash = options.hash ?? standard;
  if (!Obj.has(digests, hash)) return fail(operation, "UnsupportedAlgorithm", "Expected SHA-256, SHA-384 or SHA-512");
  const format = options.format ?? "raw";
  if (format !== "raw" && format !== "der") return fail(operation, "InvalidArgument", 'Expected the "raw" or "der" format');
  return Result.ok({ kind: "ecdsa", curve, digest: digests[hash], der: format === "der" });
}

/**
 * Generate a key pair from the platform's secure random source.
 *
 * @param algorithm - Ed25519 by default.
 * @returns The private and public key bytes. NIST public keys are uncompressed SEC1 points.
 *   A `CryptoError` reports unavailable randomness or key generation failure.
 * @example
 * ```ts
 * const pair = Signature.generateKey("ECDSA-P256").getOrThrow();
 * pair.publicKey.length; // 65
 * ```
 * @category keys
 */
export function generateKey(algorithm: Algorithm = "Ed25519"): Result<KeyPair, CryptoError> {
  const operation = "Sync.Signature.generateKey";
  return Result.gen(function* () {
    const spec = yield* resolve(operation, algorithm);
    yield* provider(operation);
    return attempt(operation, "ProviderError", "Key generation failed", () => {
      if (spec.kind === "ed25519") {
        const { secretKey, publicKey } = ed25519.keygen();
        return { privateKey: secretKey, publicKey };
      }
      const privateKey = spec.curve.utils.randomSecretKey();
      return { privateKey, publicKey: spec.curve.getPublicKey(privateKey, false) };
    });
  });
}

/**
 * Derive the public key that belongs to a private key.
 *
 * @param options - `compressed: true` returns a 33, 49 or 67-byte compressed point for NIST curves.
 * @returns The public key bytes, or a `CryptoError` for an invalid key or unsupported compression option.
 * @category keys
 */
export function publicKey(
  algorithm: Algorithm, privateKey: Uint8Array, options: { compressed?: boolean } = {},
): Result<Uint8Array<ArrayBuffer>, CryptoError> {
  const operation = "Sync.Signature.publicKey";
  return Result.gen(function* () {
    const spec = yield* resolve(operation, algorithm);
    if (spec.kind === "ed25519") {
      if (options.compressed !== undefined) return fail(operation, "InvalidArgument", "Ed25519 keys have one encoding");
      const seed = yield* bytes32(operation, privateKey, "Ed25519 private key");
      return attempt(operation, "InvalidKey", "Invalid Ed25519 private key", () => ed25519.getPublicKey(seed));
    }
    const scalar = yield* nistPrivate(operation, spec.curve, privateKey);
    return attempt(operation, "InvalidKey", "Invalid private key", () => spec.curve.getPublicKey(scalar, options.compressed === true));
  });
}

/**
 * Sign text (as UTF-8) or bytes.
 *
 * @param options - ECDSA hash and output format. See {@link Options}.
 * @returns The signature: 64 bytes for Ed25519, r ‖ s or DER for ECDSA.
 *   A `CryptoError` reports invalid key material, incompatible options or signing failure.
 * @example
 * ```ts
 * const pair = Signature.generateKey("ECDSA-P256");
 * pair.flatMap(key => Signature.sign("ECDSA-P256", key.privateKey, "hello", { format: "der" }));
 * ```
 * @category signing
 */
export function sign(
  algorithm: Algorithm, privateKey: Uint8Array, data: Input, options?: Options,
): Result<Uint8Array<ArrayBuffer>, CryptoError> {
  const operation = "Sync.Signature.sign";
  return Result.gen(function* () {
    const spec = yield* resolve(operation, algorithm, options);
    if (spec.kind === "ed25519") {
      const seed = yield* bytes32(operation, privateKey, "Ed25519 private key");
      return attempt(operation, "ProviderError", "Signing failed", () => ed25519.sign(bytes(data), seed));
    }
    const scalar = yield* nistPrivate(operation, spec.curve, privateKey);
    return attempt(operation, "ProviderError", "Signing failed", () =>
      spec.curve.sign(spec.digest(data), scalar, { prehash: false, format: spec.der ? "der" : "compact" }));
  });
}

/**
 * Verify a signature over text (as UTF-8) or bytes.
 *
 * @param options - The hash and format the signature was made with. See {@link Options}.
 * @returns Ok(true) for a valid signature and Ok(false) for any mismatch, including a malformed
 *   signature. An invalid public key is an InvalidKey error.
 * @category verification
 */
export function verify(
  algorithm: Algorithm, publicKey: Uint8Array, data: Input, signature: Uint8Array, options?: Options,
): Result<boolean, CryptoError> {
  const operation = "Sync.Signature.verify";
  return Result.gen(function* () {
    const spec = yield* resolve(operation, algorithm, options);
    if (!(signature instanceof Uint8Array)) return fail(operation, "InvalidArgument", "Expected signature bytes");
    if (spec.kind === "ed25519") {
      const key = yield* bytes32(operation, publicKey, "Ed25519 public key");
      yield* attempt(operation, "InvalidKey", "Invalid Ed25519 public key", () => ed25519.Point.fromBytes(key, false));
      return Result.ok(safely(() => ed25519.verify(signature, bytes(data), key, { zip215: false })));
    }
    const key = yield* nistPublic(operation, spec.curve, publicKey);
    const digest = spec.digest(data);
    return Result.ok(safely(() =>
      spec.curve.verify(signature, digest, key, { prehash: false, lowS: false, format: spec.der ? "der" : "compact" })));
  });
}

// noble throws for wrongly sized or undecodable signatures. Those are mismatches, not errors.
function safely(check: () => boolean) {
  try {
    return check();
  } catch {
    return false;
  }
}
