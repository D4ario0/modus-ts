/**
 * Synchronous key agreement with X25519 and ECDH on P-256, P-384 and P-521, on audited pure
 * TypeScript (`@noble/curves`). Shared secrets match Web Crypto, OpenSSL and Node.
 *
 * A shared secret is not a key. Authenticate the peer's public key separately, then run the
 * secret through `Kdf.hkdf` with a distinct context string for each purpose.
 *
 * @example
 * ```ts
 * import { Hash, Kdf, KeyAgreement } from "@modus.ts/crypto/Sync";
 *
 * const mine = KeyAgreement.generateKey("X25519").getOrThrow();
 * const peer = KeyAgreement.generateKey("X25519").getOrThrow();
 * const secret = KeyAgreement.derive("X25519", mine.privateKey, peer.publicKey);
 * const key = secret.flatMap(s => Kdf.hkdf(Hash.sha256, s, { info: "session v1" }));
 * ```
 * @module
 */
import { x25519 } from "@noble/curves/ed25519.js";
import * as Obj from "modus.ts/Obj";
import { Result } from "modus.ts/Result";
import type { CryptoError } from "../CryptoError.ts";
import { fail } from "../internal.ts";
import { attempt, bytes32, nist, nistPrivate, nistPublic, provider, type KeyPair, type NistCurve } from "./internal/curves.ts";

export type { KeyPair };

/** Supported agreement algorithms. */
export type Algorithm = "X25519" | "ECDH-P256" | "ECDH-P384" | "ECDH-P521";

const curves: Record<Exclude<Algorithm, "X25519">, NistCurve> = {
  "ECDH-P256": "P-256", "ECDH-P384": "P-384", "ECDH-P521": "P-521",
};

function curve(operation: string, algorithm: Algorithm) {
  if (algorithm === "X25519") return Result.ok(undefined);
  return Obj.has(curves, algorithm)
    ? Result.ok(nist[curves[algorithm]].curve)
    : fail(operation, "UnsupportedAlgorithm", "Unknown key agreement algorithm");
}

/**
 * Generate a key pair from the platform's secure random source.
 *
 * @param algorithm - X25519 by default.
 * @returns The private and public key bytes. NIST public keys are uncompressed SEC1 points.
 *   A `CryptoError` reports unavailable randomness or key generation failure.
 * @category keys
 */
export function generateKey(algorithm: Algorithm = "X25519"): Result<KeyPair, CryptoError> {
  const operation = "Sync.KeyAgreement.generateKey";
  return Result.gen(function* () {
    const spec = yield* curve(operation, algorithm);
    yield* provider(operation);
    return attempt(operation, "ProviderError", "Key generation failed", () => {
      if (!spec) {
        const { secretKey, publicKey } = x25519.keygen();
        return { privateKey: secretKey, publicKey };
      }
      const privateKey = spec.utils.randomSecretKey();
      return { privateKey, publicKey: spec.getPublicKey(privateKey, false) };
    });
  });
}

/**
 * Derive the public key that belongs to a private key.
 *
 * @param options - `compressed: true` returns a compressed point for NIST curves.
 *
 * @returns Public key bytes or a `CryptoError` with reason `InvalidKey` for an invalid private key.
 * @category keys
 */
export function publicKey(
  algorithm: Algorithm, privateKey: Uint8Array, options: { compressed?: boolean } = {},
): Result<Uint8Array<ArrayBuffer>, CryptoError> {
  const operation = "Sync.KeyAgreement.publicKey";
  return Result.gen(function* () {
    const spec = yield* curve(operation, algorithm);
    if (!spec) {
      if (options.compressed !== undefined) return fail(operation, "InvalidArgument", "X25519 keys have one encoding");
      const scalar = yield* bytes32(operation, privateKey, "X25519 private key");
      return attempt(operation, "InvalidKey", "Invalid X25519 private key", () => x25519.getPublicKey(scalar));
    }
    const scalar = yield* nistPrivate(operation, spec, privateKey);
    return attempt(operation, "InvalidKey", "Invalid private key", () => spec.getPublicKey(scalar, options.compressed === true));
  });
}

/**
 * Compute the shared secret with a peer.
 *
 * @param peerPublicKey - 32 bytes for X25519, or a compressed or uncompressed point for ECDH.
 * @returns 32 bytes for X25519, or the x-coordinate for ECDH: 32, 48 or 66 bytes. A peer key that
 *   is not on the curve, or an X25519 key that would give an all-zero secret, is an InvalidKey error.
 * @category key derivation
 */
export function derive(
  algorithm: Algorithm, privateKey: Uint8Array, peerPublicKey: Uint8Array,
): Result<Uint8Array<ArrayBuffer>, CryptoError> {
  const operation = "Sync.KeyAgreement.derive";
  return Result.gen(function* () {
    const spec = yield* curve(operation, algorithm);
    if (!spec) {
      const scalar = yield* bytes32(operation, privateKey, "X25519 private key");
      const peer = yield* bytes32(operation, peerPublicKey, "X25519 public key");
      return attempt(operation, "InvalidKey", "Peer public key is invalid or of low order", () =>
        x25519.getSharedSecret(scalar, peer));
    }
    const scalar = yield* nistPrivate(operation, spec, privateKey);
    const peer = yield* nistPublic(operation, spec, peerPublicKey);
    return attempt(operation, "InvalidKey", "Key agreement failed", () =>
      spec.getSharedSecret(scalar, peer, true).slice(1));
  });
}
