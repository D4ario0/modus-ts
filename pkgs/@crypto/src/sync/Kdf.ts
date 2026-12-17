/**
 * Synchronous key derivation. Choose HKDF for secrets that already have high entropy, and
 * PBKDF2 or scrypt to turn a password into a key. These block the thread for as long as the
 * cost parameters demand, so use the async `Crypto.Kdf` for password work in a UI.
 *
 * @example
 * ```ts
 * import { Hash, Kdf } from "@modus.ts/crypto/Sync";
 *
 * const secret = crypto.getRandomValues(new Uint8Array(32));
 * const salt = crypto.getRandomValues(new Uint8Array(16));
 * const key = Kdf.hkdf(Hash.sha256, secret, { salt, info: "session" });
 * ```
 * @module
 */
import { hkdf as nobleHkdf } from "@noble/hashes/hkdf.js";
import { pbkdf2 as noblePbkdf2 } from "@noble/hashes/pbkdf2.js";
import { scrypt as nobleScrypt } from "@noble/hashes/scrypt.js";
import { bytes, type Hasher, type Input } from "./Hash.ts";
import type { Redacted } from "modus.ts/Redacted";
import { Result } from "modus.ts/Result";
import { CryptoError } from "../CryptoError.ts";
import { unredact } from "../internal.ts";

// Noble reports invalid cost and length parameters with ordinary Error objects.
function derive(operation: string, run: () => Uint8Array<ArrayBuffer>) {
  return Result.try(run, cause => new CryptoError({
    operation, kind: "InvalidArgument", cause, message: `${operation}: invalid derivation parameters`,
  }));
}

/**
 * Expand high-entropy `secret` into `length` bytes (default 32). `salt` defaults to none.
 *
 * The maximum length is 255 times the hash size.
 *
 * @returns Derived bytes or a `CryptoError` with reason `InvalidArgument` for invalid derivation parameters.
 * @category key derivation
 */
export function hkdf(
  hash: Hasher, secret: Uint8Array, options: { salt?: Input; info?: Input; length?: number } = {},
): Result<Uint8Array<ArrayBuffer>, CryptoError> {
  const { salt, info, length = 32 } = options;
  return derive("Sync.Kdf.hkdf", () => nobleHkdf(hash.raw, secret, salt === undefined ? undefined : bytes(salt),
    info === undefined ? undefined : bytes(info), length) as Uint8Array<ArrayBuffer>);
}

/**
 * Derive `length` bytes (default 32) from a password with an explicit iteration count and salt.
 *
 * @returns Derived bytes or a `CryptoError` with reason `InvalidArgument` for invalid derivation parameters.
 * @category key derivation
 */
export function pbkdf2(
  hash: Hasher, password: Input | Redacted<Input>, options: { salt: Input; iterations: number; length?: number },
): Result<Uint8Array<ArrayBuffer>, CryptoError> {
  return derive("Sync.Kdf.pbkdf2", () => noblePbkdf2(hash.raw, bytes(unredact(password)), bytes(options.salt),
    { c: options.iterations, dkLen: options.length ?? 32 }));
}

/**
 * Derive `length` bytes (default 32) from a password with scrypt.
 * `N` is the CPU and memory cost and must be a power of two. 2^17 with `r` 8 and `p` 1 is a common choice.
 *
 * @returns Derived bytes or a `CryptoError` with reason `InvalidArgument` for invalid derivation parameters.
 * @category key derivation
 */
export function scrypt(
  password: Input | Redacted<Input>, options: { salt: Input; N: number; r?: number; p?: number; length?: number },
): Result<Uint8Array<ArrayBuffer>, CryptoError> {
  const { salt, N, r = 8, p = 1, length = 32 } = options;
  return derive("Sync.Kdf.scrypt", () => nobleScrypt(bytes(unredact(password)), bytes(salt), { N, r, p, dkLen: length }));
}
