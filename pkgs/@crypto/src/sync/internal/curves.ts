/** Curve tables and key helpers shared by Sync.Signature and Sync.KeyAgreement. @internal */
import { p256, p384, p521 } from "@noble/curves/nist.js";
import * as Obj from "modus.ts/Obj";
import { Result } from "modus.ts/Result";
import { CryptoError } from "../../CryptoError.ts";
import { fail } from "../../internal.ts";

export type Curve = typeof p256;
export type NistCurve = "P-256" | "P-384" | "P-521";

export const nist: Record<NistCurve, { curve: Curve; hash: "SHA-256" | "SHA-384" | "SHA-512" }> = {
  "P-256": { curve: p256, hash: "SHA-256" },
  "P-384": { curve: p384, hash: "SHA-384" },
  "P-521": { curve: p521, hash: "SHA-512" },
};

/** A private key and its public key, as plain bytes. */
export interface KeyPair {
  /** Keep secret. A scalar for ECDSA and ECDH, a 32-byte seed for Ed25519 and X25519. */
  readonly privateKey: Uint8Array<ArrayBuffer>;
  /** Safe to share. An uncompressed SEC1 point for NIST curves, 32 bytes for Ed25519 and X25519. */
  readonly publicKey: Uint8Array<ArrayBuffer>;
}

export function provider(operation: string): Result<void, CryptoError> {
  if (!globalThis.crypto?.getRandomValues) return fail(operation, "ProviderUnavailable", "Secure randomness is unavailable");
  return Result.ok(undefined);
}

/** Run a noble call. Its exceptions mean the key or input was rejected. */
export const attempt = <T>(operation: string, kind: "InvalidKey" | "ProviderError", message: string, run: () => T) =>
  Result.try(run, cause => new CryptoError({ operation, kind, cause, message }));

/** Check a NIST private key: the right length and a scalar in [1, n - 1]. */
export function nistPrivate(operation: string, curve: Curve, key: Uint8Array): Result<Uint8Array, CryptoError> {
  return key instanceof Uint8Array && curve.utils.isValidSecretKey(key)
    ? Result.ok(key)
    : fail(operation, "InvalidKey", "Invalid private key for this curve");
}

/** Check a NIST public key: a compressed or uncompressed SEC1 point on the curve, not infinity. */
export function nistPublic(operation: string, curve: Curve, key: Uint8Array): Result<Uint8Array, CryptoError> {
  if (!(key instanceof Uint8Array)) return fail(operation, "InvalidKey", "Expected public key bytes");
  return attempt(operation, "InvalidKey", "Public key is not a point on this curve", () => {
    curve.Point.fromBytes(key).assertValidity();
    return key;
  });
}

export const bytes32 = (operation: string, key: Uint8Array, what: string): Result<Uint8Array, CryptoError> =>
  key instanceof Uint8Array && key.length === 32 ? Result.ok(key) : fail(operation, "InvalidKey", `Expected a 32-byte ${what}`);

/**
 * Validate a compressed or uncompressed SEC1 point and return it uncompressed.
 * Shared with `@modus.ts/pki` so certificates and key files use the same checks as signing.
 */
export function uncompressedPoint(operation: string, name: NistCurve, key: Uint8Array): Result<Uint8Array<ArrayBuffer>, CryptoError> {
  const entry = Obj.has(nist, name) ? nist[name] : undefined;
  if (!entry) return fail(operation, "UnsupportedAlgorithm", "Unknown curve");
  return nistPublic(operation, entry.curve, key).flatMap(point =>
    attempt(operation, "InvalidKey", "Public key is not a point on this curve",
      () => entry.curve.Point.fromBytes(point).toBytes(false) as Uint8Array<ArrayBuffer>));
}
