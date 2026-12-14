import { Result } from "../internal/result.ts";

import { CryptoError, ValidationError } from "./CryptoError.ts";
import * as WebCrypto from "./WebCrypto.ts";
export { CryptoError, ValidationError };
export type { KeyOptions } from "./WebCrypto.ts";

/**
 * Supported SHA-2 algorithms for hashing and HMAC, as constants: `Algorithm.SHA256` is `"SHA-256"`.
 * The string literals are accepted everywhere the constants are.
 */
export const Algorithm = Object.freeze({ SHA256: "SHA-256", SHA384: "SHA-384", SHA512: "SHA-512" } as const);
export type Algorithm = typeof Algorithm[keyof typeof Algorithm];

export const supported = (algorithm: string): algorithm is Algorithm =>
  algorithm === "SHA-256" || algorithm === "SHA-384" || algorithm === "SHA-512";

export const failure = (operation: string, cause: unknown) =>
  Result.err(new CryptoError({ operation, cause, message: `Web Crypto failed during ${operation}` }));

export async function run<T>(operation: string, fn: (web: Crypto) => Promise<T>, provider?: Crypto): Promise<Result<T, CryptoError>> {
  const result = WebCrypto.get(provider);
  if (result.isErr()) return failure(operation, result.error.cause);
  try { return Result.ok(await fn(result.value)); }
  catch (cause) { return failure(operation, cause); }
}

const encoder = new TextEncoder();

/** Web Crypto rejects SharedArrayBuffer. Preserve the visible range of typed array views. */
export const input = (v: string | Uint8Array): Uint8Array<ArrayBuffer> => {
  if (typeof v === "string") return encoder.encode(v);
  return v.buffer instanceof ArrayBuffer
    ? new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
    : new Uint8Array(v);
};

export type AesSize = 128 | 192 | 256;
export const rsa = (name: "RSA-PSS" | "RSA-OAEP" | "RSASSA-PKCS1-v1_5") => ({
  name, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256",
});

export function checkKey(key: CryptoKey, ...names: string[]) {
  if (!names.includes(key.algorithm.name))
    throw new ValidationError("InvalidKey", "Incompatible key algorithm");
}

export function aes(name: string, length: AesSize) {
  if (![128, 192, 256].includes(length))
    throw new ValidationError("InvalidArgument", "Invalid AES key length");
  return { name, length };
}
