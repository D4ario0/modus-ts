/**
 * Unauthenticated CBC with PKCS#7 padding for existing formats only.
 * Authenticate before decrypting. Prefer Aead for new protocols.
 *
 * Each constructor validates the key and IV and returns a {@link Cbc} bound to them.
 * 3DES and RC2 exist only to open old PKCS#12 files.
 *
 * @example
 * ```ts
 * import { Legacy } from "@modus.ts/crypto/Sync";
 *
 * const plain = Legacy.Cipher.aesCbc(key, iv)
 *   .flatMap(cipher => cipher.decrypt(ciphertext)); // Result<Uint8Array, CryptoError>
 * ```
 * @module
 */
import { cbc } from "@noble/ciphers/aes.js";
import { Result } from "modus.ts/Result";
import { fail } from "../../internal.ts";
import { CryptoError } from "../../CryptoError.ts";
import { bytes, type Input } from "../Hash.ts";
import { decrypt64, encrypt64, type Block64 } from "../internal/cbc64.ts";
import { tripleDes } from "../internal/tripleDes.ts";
import { rc2 } from "../internal/rc2.ts";

/** A cipher bound to one key and IV. Decrypt as often as needed, encrypt once. */
export interface Cbc {
  /** Single use. Bind a fresh IV before encrypting another message. */
  encrypt(data: Input): Result<Uint8Array<ArrayBuffer>, CryptoError>;
  /** Bad padding and incomplete ciphertext both return InvalidArgument. */
  decrypt(ciphertext: Uint8Array): Result<Uint8Array<ArrayBuffer>, CryptoError>;
}

/** Same as {@link Cbc}, returned by {@link aesCbc}. */
export type AesCbc = Cbc;

function bind(
  operation: string,
  encrypt: (data: Uint8Array) => Uint8Array<ArrayBuffer>,
  decrypt: (data: Uint8Array) => Uint8Array<ArrayBuffer> | undefined,
): Result<Cbc, CryptoError> {
  let consumed = false;
  const badCiphertext = () => new CryptoError({
    operation: operation + ".decrypt", kind: "InvalidArgument", message: "Ciphertext could not be decrypted",
  });
  return Result.ok<Cbc>({
    encrypt(data) {
      if (consumed) return fail(operation + ".encrypt", "InvalidArgument", "Encryption requires a fresh IV");
      consumed = true;
      return Result.try(() => encrypt(bytes(data)), cause => new CryptoError({
        operation: operation + ".encrypt", kind: "ProviderError", cause, message: "Encryption failed",
      }));
    },
    decrypt(data) {
      return Result.try(() => decrypt(data), badCiphertext).flatMap(plain =>
        plain === undefined ? Result.error(badCiphertext()) : Result.ok(plain));
    },
  });
}

/**
 * Bind an AES key of 16, 24 or 32 bytes and a 16-byte IV.
 *
 * @returns A {@link Cbc}, or a CryptoError with kind `InvalidKey` or `InvalidArgument`.
 */
export function aesCbc(key: Uint8Array, iv: Uint8Array): Result<AesCbc, CryptoError> {
  const operation = "Sync.Legacy.Cipher.aesCbc";
  if (![16, 24, 32].includes(key.length)) return fail(operation, "InvalidKey", "AES keys are 16, 24 or 32 bytes");
  if (iv.length !== 16) return fail(operation, "InvalidArgument", "AES-CBC needs a 16-byte IV");
  return bind(operation, data => cbc(key, iv).encrypt(data), data => cbc(key, iv).decrypt(data));
}

function bind64(operation: string, iv: Uint8Array, make: () => Block64) {
  if (iv.length !== 8) return fail(operation, "InvalidArgument", "Expected an 8-byte IV");
  return bind(operation, data => encrypt64(make, iv, data), data => decrypt64(make, iv, data));
}

/**
 * Two-key (16 bytes) or three-key (24 bytes) EDE 3DES with an 8-byte IV.
 * Its 64-bit block makes long messages unsafe. Use it only to read existing data.
 *
 * @returns A {@link Cbc}, or a CryptoError with kind `InvalidKey` or `InvalidArgument`.
 */
export function tripleDesCbc(key: Uint8Array, iv: Uint8Array): Result<Cbc, CryptoError> {
  const operation = "Sync.Legacy.Cipher.tripleDesCbc";
  if (key.length !== 16 && key.length !== 24) return fail(operation, "InvalidKey", "Expected 16 or 24 key bytes");
  return bind64(operation, iv, () => tripleDes(key));
}

/**
 * RC2 with an 8-byte IV. Effective strength defaults to the supplied key's bit length.
 * RC2 is broken. It is here because old PKCS#12 files encrypt certificates with 40-bit RC2.
 *
 * @param key - 1 to 128 bytes.
 * @param options - `effectiveKeyBits` from 1 to 1024, e.g. 40 for RC2-40 with a 5-byte key.
 * @returns A {@link Cbc}, or a CryptoError with kind `InvalidKey` or `InvalidArgument`.
 */
export function rc2Cbc(
  key: Uint8Array, iv: Uint8Array, options: { effectiveKeyBits?: number } = {},
): Result<Cbc, CryptoError> {
  const operation = "Sync.Legacy.Cipher.rc2Cbc";
  if (!key.length || key.length > 128) return fail(operation, "InvalidKey", "Expected 1 to 128 key bytes");
  const bits = options.effectiveKeyBits ?? key.length * 8;
  if (!Number.isInteger(bits) || bits < 1 || bits > 1024)
    return fail(operation, "InvalidArgument", "Expected 1 to 1024 effective key bits");
  return bind64(operation, iv, () => rc2(key, bits));
}
