/**
 * Base64 in two alphabets (RFC 4648):
 * - **standard** (§4): `+` and `/`, `=` padding. {@link encode}, {@link decode}, {@link decodeStr}.
 * - **URL-safe** (§5): `-` and `_`, no padding on output. {@link encodeUrl}, {@link decodeUrl},
 *   {@link decodeStrUrl}.
 *
 * Encoding returns a string. Decoding returns a
 * `Result` with a {@link DecodeError}. Each decoder accepts only its own alphabet. The URL-safe
 * decoder accepts input with or without `=` padding; the standard decoder requires it.
 *
 * @example
 * ```ts
 * import { Base64 } from "modus-ts";
 *
 * Base64.encode("hi?>"); // "aGk/Pg=="
 * Base64.encodeUrl("hi?>"); // "aGk_Pg"
 * Base64.decodeStrUrl("aGk_Pg").unwrap(); // "hi?>"
 * ```
 *
 * @module
 */

import { Result, TaggedError } from "../internal/result.ts";
import * as Utf8 from "./Utf8.ts";

/**
 * The input was not valid base64 for the alphabet used, or decoded to invalid UTF-8
 * (`decodeStr`, `decodeStrUrl`).
 *
 * @category errors
 */
export class DecodeError extends TaggedError("Base64.DecodeError")<{
  /** The underlying exception. */
  cause: unknown;
  message: string;
}> {}

const toBytes = (v: string | Uint8Array): Uint8Array =>
  typeof v === "string" ? Utf8.encode(v) : v;

const toStr = (bytes: Uint8Array): Result<string, DecodeError> =>
  Utf8.decode(bytes).mapError((cause) => new DecodeError({ cause, message: "Invalid UTF-8" }));

// -- standard alphabet ----------------------------------------------------

/**
 * Encode text or bytes to padded base64 (standard alphabet).
 *
 * @param v - A string (encoded as UTF-8) or raw bytes.
 * @returns The base64 text.
 * @example
 * ```ts
 * Base64.encode("hi?>"); // "aGk/Pg=="
 * Base64.encode(new Uint8Array([1, 2, 3])); // "AQID"
 * ```
 * @category encoding
 */
export const encode = (v: string | Uint8Array): string =>
  toBytes(v).toBase64();

/**
 * Decode base64 (standard alphabet) to bytes. Padding is required and the URL-safe alphabet is rejected.
 *
 * @param v - Padded base64 text.
 * @returns `Ok` with the bytes, or `Err` with a {@link DecodeError}.
 * @example
 * ```ts
 * Base64.decode("AQID").unwrap(); // Uint8Array [1, 2, 3]
 * Base64.decode("not base64!!"); // Err(DecodeError)
 * ```
 * @category decoding
 */
export const decode = (v: string): Result<Uint8Array<ArrayBuffer>, DecodeError> =>
  Result.try({
    try: () => Uint8Array.fromBase64(v),
    catch: (cause) => new DecodeError({ cause, message: "Invalid base64" }),
  });

/**
 * Decode base64 (standard alphabet) to a UTF-8 string.
 *
 * @param v - Padded base64 text.
 * @returns `Ok` with the string, or `Err` with a {@link DecodeError} if the base64 is invalid
 *   or the bytes are not valid UTF-8 (never silently replaced).
 * @example
 * ```ts
 * Base64.decodeStr("aGk/Pg==").unwrap(); // "hi?>"
 * ```
 * @category decoding
 */
export const decodeStr = (v: string): Result<string, DecodeError> => decode(v).andThen(toStr);

// -- URL-safe alphabet ----------------------------------------------------

/**
 * Encode text or bytes to unpadded base64url (URL-safe alphabet).
 *
 * @param v - A string (encoded as UTF-8) or raw bytes.
 * @returns The base64url text.
 * @example
 * ```ts
 * Base64.encodeUrl("hi?>"); // "aGk_Pg"
 * ```
 * @category encoding
 */
export const encodeUrl = (v: string | Uint8Array): string =>
  toBytes(v).toBase64({ alphabet: "base64url", omitPadding: true });

/**
 * Decode base64url (URL-safe alphabet) to bytes. Padding is optional; the standard alphabet is rejected.
 *
 * @param v - base64url text, padded or not.
 * @returns `Ok` with the bytes, or `Err` with a {@link DecodeError}.
 * @example
 * ```ts
 * Base64.decodeUrl("aGk_Pg").unwrap(); // Uint8Array of "hi?>"
 * Base64.decodeUrl("aGk/Pg=="); // Err(DecodeError): standard alphabet
 * ```
 * @category decoding
 */
export const decodeUrl = (v: string): Result<Uint8Array<ArrayBuffer>, DecodeError> =>
  Result.try({
    try: () => Uint8Array.fromBase64(v, { alphabet: "base64url", lastChunkHandling: "loose" }),
    catch: (cause) => new DecodeError({ cause, message: "Invalid base64url" }),
  });

/**
 * Decode base64url (URL-safe alphabet) to a UTF-8 string.
 *
 * @param v - base64url text, padded or not.
 * @returns `Ok` with the string, or `Err` with a {@link DecodeError} if the base64url is invalid
 *   or the bytes are not valid UTF-8 (never silently replaced).
 * @example
 * ```ts
 * Base64.decodeStrUrl("aGk_Pg").unwrap(); // "hi?>"
 * ```
 * @category decoding
 */
export const decodeStrUrl = (v: string): Result<string, DecodeError> => decodeUrl(v).andThen(toStr);
