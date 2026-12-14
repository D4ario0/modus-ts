/**
 * UTF-8, the character encoding between strings and bytes. Same shape as `Base64` and `Hex`:
 * `encode` turns the text into bytes, `decode` turns bytes back into text.
 *
 * Decoding is strict: invalid or truncated sequences are an error and are never replaced with
 * U+FFFD, so corrupt input cannot slip through as plausible-looking text.
 *
 * @example
 * ```ts
 * import { Utf8 } from "modus-ts";
 *
 * Utf8.encode("hé"); // Uint8Array [104, 195, 169]
 * Utf8.decode(new Uint8Array([104, 195, 169])).unwrap(); // "hé"
 * ```
 *
 * @module
 */

import { Result, TaggedError } from "../internal/result.ts";

/**
 * The bytes were not valid UTF-8.
 *
 * @category errors
 */
export class DecodeError extends TaggedError("Utf8.DecodeError")<{
  /** The underlying exception. */
  cause: unknown;
  message: string;
}> {}

const enc = new TextEncoder();
const dec = new TextDecoder("utf-8", { fatal: true });

/**
 * The UTF-8 bytes of a string.
 *
 * @param v - Any string. Lone surrogates are encoded as U+FFFD, as `TextEncoder` does.
 * @returns The bytes.
 * @example
 * ```ts
 * Utf8.encode("😀"); // Uint8Array [240, 159, 152, 128]
 * ```
 * @category encoding
 */
export const encode = (v: string): Uint8Array<ArrayBuffer> =>
  new Uint8Array(enc.encode(v));

/**
 * Decode bytes as strict UTF-8. A leading BOM is dropped.
 *
 * @param v - UTF-8 bytes.
 * @returns `Ok` with the string, or `Err` with a {@link DecodeError}.
 * @example
 * ```ts
 * Utf8.decode(new Uint8Array([0xff])); // Err(DecodeError)
 * ```
 * @category decoding
 */
export const decode = (v: Uint8Array): Result<string, DecodeError> =>
  Result.try({
    try: () => dec.decode(v),
    catch: (cause) => new DecodeError({ cause, message: "Invalid UTF-8" }),
  });
