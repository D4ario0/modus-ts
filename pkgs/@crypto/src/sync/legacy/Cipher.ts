/**
 * Unauthenticated AES-CBC, for existing formats. An attacker can alter the ciphertext without
 * detection, so do not choose it for new designs. Use `Aead` instead.
 *
 * @example
 * ```ts
 * import { Legacy } from "@modus.ts/crypto/Sync";
 *
 * const plaintext = Legacy.Cipher.aesCbc(key, iv).flatMap(box => box.decrypt(ciphertext));
 * ```
 * @module
 */
import { cbc } from "@noble/ciphers/aes.js";
import { Result } from "modus.ts/Result";
import { fail } from "../../internal.ts";
import { CryptoError } from "../../CryptoError.ts";
import { bytes, type Input } from "../Hash.ts";

/** AES in CBC mode with PKCS#7 padding. It does not authenticate the data. */
export interface AesCbc {
  encrypt(data: Input): Result<Uint8Array<ArrayBuffer>, CryptoError>;
  /** Fails with an `InvalidArgument` {@link CryptoError} for bad padding or a ciphertext that is not a whole number of blocks. */
  decrypt(ciphertext: Uint8Array): Result<Uint8Array<ArrayBuffer>, CryptoError>;
}

/**
 * Bind a 16, 24 or 32 byte key and a 16-byte IV.
 *
 * @returns A cipher or an InvalidKey or InvalidArgument error.
 */
export function aesCbc(key: Uint8Array, iv: Uint8Array): Result<AesCbc, CryptoError> {
  const operation = "Sync.Legacy.Cipher.aesCbc";
  if (![16, 24, 32].includes(key.length)) return fail(operation, "InvalidKey", "AES keys are 16, 24 or 32 bytes");
  if (iv.length !== 16) return fail(operation, "InvalidArgument", "AES-CBC needs a 16-byte IV");
  return Result.ok<AesCbc>({
    encrypt: data => Result.try(
      () => cbc(key, iv).encrypt(bytes(data)),
      cause => new CryptoError({
        operation: operation + ".encrypt", kind: "ProviderError", cause, message: "Encryption failed",
      }),
    ),
    decrypt: ciphertext => Result.try(
      () => cbc(key, iv).decrypt(ciphertext) as Uint8Array<ArrayBuffer>,
      () => new CryptoError({
        operation: "Sync.Legacy.Cipher.aesCbc.decrypt",
        kind: "InvalidArgument",
        message: "Ciphertext could not be decrypted",
      }),
    ),
  });
}
