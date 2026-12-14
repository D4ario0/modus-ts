/**
 * Hexadecimal encoding. Output is lowercase; input is case-insensitive and must have even length.
 *
 * @example
 * ```ts
 * import { Hex } from "modus.ts";
 *
 * Hex.encode("hi"); // "6869"
 * Hex.decodeStr("6869").unwrap(); // "hi"
 * ```
 *
 * @module
 */

import { random as random_ } from "../Bytes.ts";
import * as Utf8 from "./Utf8.ts";
import { Result, TaggedError } from "../internal/result.ts";

/**
 * The input was not valid hex, or decoded to invalid UTF-8 (`decodeStr`).
 *
 * @category errors
 */
export class DecodeError extends TaggedError("Hex.DecodeError")<{
  /** The underlying exception. */
  cause: unknown;
  message: string;
}> {}

/**
 * Encode text or bytes to lowercase hex.
 *
 * @param v - A string (encoded as UTF-8) or raw bytes.
 * @returns The hex text.
 * @example
 * ```ts
 * Hex.encode(new Uint8Array([222, 173])); // "dead"
 * ```
 * @category encoding
 */
export const encode = (v: string | Uint8Array): string =>
  (typeof v === "string" ? Utf8.encode(v) : v).toHex();

/**
 * Decode hex to bytes.
 *
 * @param v - Hex text of even length, any case.
 * @returns `Ok` with the bytes, or `Err` with a {@link DecodeError} (odd length, non-hex characters).
 * @example
 * ```ts
 * Hex.decode("DEADbeef").unwrap(); // Uint8Array [222, 173, 190, 239]
 * Hex.decode("abc"); // Err(DecodeError): odd length
 * ```
 * @category decoding
 */
export const decode = (v: string): Result<Uint8Array<ArrayBuffer>, DecodeError> =>
  Result.try({
    try: () => Uint8Array.fromHex(v),
    catch: (cause) => new DecodeError({ cause, message: "Invalid hex" }),
  });

/**
 * Decode hex to a UTF-8 string.
 *
 * @param v - Hex text of even length, any case.
 * @returns `Ok` with the string, or `Err` with a {@link DecodeError} if the hex is invalid or
 *   the bytes are not valid UTF-8 (never silently replaced).
 * @example
 * ```ts
 * Hex.decodeStr("6869").unwrap(); // "hi"
 * ```
 * @category decoding
 */
export const decodeStr = (v: string): Result<string, DecodeError> =>
  decode(v).andThen((bytes) =>
    Utf8.decode(bytes).mapError((cause) => new DecodeError({ cause, message: "Invalid UTF-8" })),
  );

/**
 * Random bytes as lowercase hex, from the platform CSPRNG (`crypto.getRandomValues`), so it is
 * suitable for tokens and identifiers.
 *
 * @param n - Number of random bytes (the output has `2 * n` characters). Must be a non-negative
 *   integer; anything else is a programmer error and throws `RangeError`.
 * @returns The hex text.
 * @example
 * ```ts
 * Hex.random(16); // e.g. "3f9a…" (32 hex characters)
 * ```
 * @category generating
 */
export const random = (n: number): string => random_(n).toHex();
