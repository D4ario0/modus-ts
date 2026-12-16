/**
 * Synchronous authenticated encryption. Bind a key once with {@link make}, then seal and open
 * messages. By default, `seal` draws a fresh random nonce, which is returned as `iv` so a sealed
 * message has the same shape as the async `Crypto.Aead`. AES-GCM output from either side opens on the other.
 *
 * @example
 * ```ts
 * import { Aead } from "@modus.ts/crypto/Sync";
 *
 * const key = crypto.getRandomValues(new Uint8Array(32));
 * const sealed = Aead.make("ChaCha20-Poly1305", key)
 *   .flatMap(box => box.seal("hello", { additionalData: "v1" }));
 * ```
 * @module
 */
import { chacha20poly1305, xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { gcm } from "@noble/ciphers/aes.js";
import { randomBytes } from "../SecureRandom.ts";
import * as Obj from "modus.ts/Obj";
import { Result } from "modus.ts/Result";
import { CryptoError } from "../CryptoError.ts";
import { fail } from "../internal.ts";
import { bytes, type Input } from "./Hash.ts";

export type Algorithm = "AES-GCM" | "ChaCha20-Poly1305" | "XChaCha20-Poly1305";

/** Everything needed to open a message except the key. The ciphertext ends with the 16-byte tag. */
export interface Sealed {
  iv: Uint8Array;
  ciphertext: Uint8Array;
}

export interface Options {
  /** Authenticated but not encrypted. Supply the same value to `open`. */
  additionalData?: Input;
}

export interface Aead {
  readonly algorithm: Algorithm;
  /** Encrypt with a fresh random nonce. Never reuse an explicit nonce with the same key.
   * @returns A sealed message or a `CryptoError` for an invalid nonce, unavailable randomness or encryption failure.
   */
  seal(data: Input, options?: Options & { nonce?: Uint8Array }): Result<Sealed, CryptoError>;
  /** Verify the tag and return plaintext. A `CryptoError` reports `InvalidArgument` for a wrong IV length
   * or `DecryptionFailed` for a failed authentication check.
   */
  open(sealed: Sealed, options?: Options): Result<Uint8Array<ArrayBuffer>, CryptoError>;
}

const constructors = {
  "AES-GCM": { make: gcm, nonce: 12, keys: [16, 24, 32] },
  "ChaCha20-Poly1305": { make: chacha20poly1305, nonce: 12, keys: [32] },
  "XChaCha20-Poly1305": { make: xchacha20poly1305, nonce: 24, keys: [32] },
} as const;

/**
 * Bind a key to a cipher for repeated sealing and opening.
 *
 * @returns A cipher or a `CryptoError` with reason `InvalidKey` for an incompatible key length.
 * @category construction
 */
export function make(algorithm: Algorithm, key: Uint8Array): Result<Aead, CryptoError> {
  if (!Obj.has(constructors, algorithm))
    return fail("Sync.Aead.make", "UnsupportedAlgorithm", "Unknown AEAD algorithm");
  const spec = constructors[algorithm];
  if (!(spec.keys as readonly number[]).includes(key.length)) {
    return fail("Sync.Aead.make", "InvalidKey",
      `${algorithm} needs a key of ${spec.keys.join(", ")} bytes, got ${key.length}`,
    );
  }
  const cipher = (nonce: Uint8Array, options?: Options) =>
    spec.make(
      key,
      nonce,
      options?.additionalData === undefined ? undefined : bytes(options.additionalData),
    );
  return Result.ok<Aead>({
    algorithm,
    seal(data, options) {
      const operation = "Sync.Aead.seal";
      let nonce = options?.nonce;
      if (nonce === undefined) {
        if (!globalThis.crypto?.getRandomValues)
          return fail(operation, "ProviderUnavailable", "Secure randomness is unavailable");
        const generated = randomBytes(spec.nonce);
        if (!generated.ok)
          return Result.error(new CryptoError({
            operation, kind: "ProviderError", cause: generated.error, message: "Nonce generation failed",
          }));
        nonce = generated.value;
      }
      if (nonce.length !== spec.nonce)
        return fail(operation, "InvalidArgument", `${algorithm} needs a ${spec.nonce}-byte nonce`);
      const iv = nonce;
      return Result.try(
        () => ({ iv, ciphertext: cipher(iv, options).encrypt(bytes(data)) }),
        cause => new CryptoError({ operation, kind: "ProviderError", cause, message: "Encryption failed" }),
      );
    },
    open(sealed, options) {
      if (sealed.iv.length !== spec.nonce) {
        return fail("Sync.Aead.open", "InvalidArgument", `Expected a ${spec.nonce}-byte IV`);
      }
      return Result.try(
        () => cipher(sealed.iv, options).decrypt(sealed.ciphertext),
        () =>
          new CryptoError({
            operation: "Sync.Aead.open",
            kind: "DecryptionFailed",
            message: "Message could not be authenticated",
          }),
      );
    },
  });
}
