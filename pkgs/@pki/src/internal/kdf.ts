/** The RFC 7292 password KDF, exported as `Pkcs12.deriveKey`. @internal */
import * as Num from "modus.ts/Num";
import { Result } from "modus.ts/Result";
import type { Redacted } from "modus.ts/Redacted";
import { CryptoError, fail, unredact } from "@modus.ts/crypto/internal";
import { sha1, sha256, type Hasher } from "./primitives.ts";

/** Parameters for {@link deriveKey}, normally read from the PFX being opened. */
export interface DeriveOptions {
  /** Diversifier for the output: an encryption key, a CBC IV or a MAC key. */
  readonly purpose: "key" | "iv" | "mac";
  /** Up to 64 KiB. */
  readonly salt: Uint8Array;
  /** From 1 to 2,000,000. */
  readonly iterations: number;
  /** Output size in bytes, from 1 to 64. */
  readonly length: number;
}

/**
 * RFC 7292 Appendix B. A null password omits even the two-byte terminator.
 * The password is encoded as UTF-16BE, so non-ASCII passwords match other implementations.
 * Intermediate buffers are zeroed before returning.
 *
 * Only for existing PKCS#12 files. Use `Kdf.pbkdf2` or `scrypt` from `@modus.ts/crypto/Sync` for anything new.
 *
 * @param hash - `Legacy.Hash.sha1` or `Hash.sha256` from `@modus.ts/crypto/Sync`. Other hashes fail
 *   with `UnsupportedAlgorithm`.
 * @param password - Up to 65,536 UTF-16 code units, or `null` for no password, which differs from `""`.
 * @param options - Purpose, salt, iteration count and output length.
 * @returns The derived bytes or a `CryptoError`: `InvalidArgument` for an oversized password or invalid
 *   options, `UnsupportedAlgorithm` for another hash or `ProviderError` if derivation fails.
 * @example
 * ```ts
 * import { Legacy } from "@modus.ts/crypto/Sync";
 * import { Pkcs12 } from "@modus.ts/pki";
 *
 * const salt = crypto.getRandomValues(new Uint8Array(16));
 * Pkcs12.deriveKey(Legacy.Hash.sha1, "password", {
 *   purpose: "key", salt, iterations: 2048, length: 24,
 * }); // Result<Uint8Array, CryptoError>
 * ```
 * @category key derivation
 */
export function deriveKey(hash: Hasher, secret: string | Redacted<string> | null, options: DeriveOptions): Result<Uint8Array, CryptoError> {
  const password = unredact(secret);
  const operation = "Pkcs12.deriveKey";
  if (hash !== sha1 && hash !== sha256) return fail(operation, "UnsupportedAlgorithm", "Expected SHA-1 or SHA-256");
  const { salt, purpose, iterations, length } = options;
  const id = purpose === "key" ? 1 : purpose === "iv" ? 2 : purpose === "mac" ? 3 : 0;
  if (!id || !Num.isSafeInteger(iterations) || !Num.isBetween(iterations, { min: 1, max: 2_000_000 }) ||
    !Num.isSafeInteger(length) || !Num.isBetween(length, { min: 1, max: 64 }) || salt.length > 65536 || (password?.length ?? 0) > 65536)
    return fail(operation, "InvalidArgument", "Invalid PKCS#12 derivation parameters");

  return Result.try(() => {
    const block = hash.blockLen;
    const padded = (n: number) => Math.ceil(n / block) * block;
    const passwordSize = password === null ? 0 : (password.length + 1) * 2;
    const passwordStart = block + padded(salt.length);
    const input = new Uint8Array(passwordStart + padded(passwordSize));
    const output = new Uint8Array(length);
    let digest: Uint8Array | undefined;
    try {
      input.fill(id, 0, block);
      for (let i = block; i < passwordStart; i++) input[i] = salt[(i - block) % salt.length];
      if (password !== null) {
        const view = new DataView(input.buffer);
        for (let i = passwordStart; i < input.length; i += 2) {
          const index = ((i - passwordStart) % passwordSize) / 2;
          if (index < password.length) view.setUint16(i, password.charCodeAt(index));
        }
      }
      for (let at = 0; at < length; at += hash.outputLen) {
        digest = hash(input);
        for (let round = 1; round < iterations; round++) {
          const previous: Uint8Array = digest;
          digest = hash(previous);
          previous.fill(0);
        }
        output.set(digest.subarray(0, length - at), at);
        if (at + digest.length >= length) break;
        // Add the repeated digest plus one to each big-endian block of I.
        for (let i = block; i < input.length; i += block) {
          let carry = 1;
          for (let j = block - 1; j >= 0; j--) {
            const sum = input[i + j] + digest[j % digest.length] + carry;
            input[i + j] = sum;
            carry = sum >> 8;
          }
        }
        digest.fill(0);
      }
      return output;
    } finally {
      digest?.fill(0);
      input.fill(0);
    }
  }, cause => new CryptoError({ operation, kind: "ProviderError", cause, message: "Key derivation failed" }));
}
