/**
 * Base45 encoding (RFC 9285). Every output character is in the QR alphanumeric charset, so a
 * payload fits QR alphanumeric mode at 5.5 bits per character instead of byte mode's 8.
 * Output is uppercase; decoding is case-sensitive, as the RFC requires.
 *
 * @example
 * ```ts
 * import * as Base45 from "@modus.ts/extras/Base45";
 *
 * Base45.encode("Hello!!"); // "%69 VD92EX0"
 * Base45.decodeStr("%69 VD92EX0").unwrap(); // "Hello!!"
 * ```
 *
 * @module
 */

import { Result, TaggedError, Utf8 } from "modus.ts";

/** The RFC 9285 alphabet, indexed by base45 digit value (0..44). */
export const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";

const codes = Uint8Array.from(alphabet, (c) => c.charCodeAt(0));

// Inverse lookup by char code; -1 marks "not in alphabet".
const values = new Int8Array(128).fill(-1);
for (let i = 0; i < alphabet.length; i++) values[alphabet.charCodeAt(i)] = i;

const ascii = new TextDecoder();

const valueAt = (s: string, i: number): number => {
  const code = s.charCodeAt(i);
  return code < 128 ? (values[code] as number) : -1;
};

/**
 * The input was not valid base45, or decoded to invalid UTF-8 (`decodeStr`).
 *
 * @category errors
 */
export class DecodeError extends TaggedError("Base45.DecodeError")<{
  /** Position of the offending group in the input, when known. */
  position?: number;
  /** The underlying exception, for UTF-8 failures. */
  cause?: unknown;
  message: string;
}> {}

/**
 * Encode text or bytes to base45.
 * Each byte pair becomes three characters; a trailing odd byte becomes two.
 *
 * @param v - A string (encoded as UTF-8) or raw bytes.
 * @returns The base45 text.
 * @example
 * ```ts
 * Base45.encode("ietf!"); // "QED8WEX0"
 * ```
 * @category encoding
 */
export const encode = (v: string | Uint8Array): string => {
  const bytes = typeof v === "string" ? Utf8.encode(v) : v;
  const pairs = bytes.length >> 1;
  const out = new Uint8Array(pairs * 3 + (bytes.length & 1) * 2);
  for (let i = 0; i < pairs; i++) {
    const n = (bytes[i * 2] as number) * 256 + (bytes[i * 2 + 1] as number);
    out[i * 3] = codes[n % 45] as number;
    out[i * 3 + 1] = codes[Math.trunc(n / 45) % 45] as number;
    out[i * 3 + 2] = codes[Math.trunc(n / 2025)] as number;
  }
  if (bytes.length & 1) {
    const n = bytes[bytes.length - 1] as number;
    out[out.length - 2] = codes[n % 45] as number;
    out[out.length - 1] = codes[Math.trunc(n / 45)] as number;
  }
  return ascii.decode(out);
};

/**
 * Decode base45 to bytes.
 *
 * @param v - Base45 text. Length mod 3 must not be 1.
 * @returns `Ok` with the bytes, or `Err` with a {@link DecodeError} for a bad length, a character
 *   outside the alphabet, or a group that overflows its byte width (rejected, never truncated,
 *   so two encodings cannot mean one value).
 * @example
 * ```ts
 * Base45.decode("QED8WEX0").unwrap(); // bytes of "ietf!"
 * Base45.decode("GGW"); // Err(DecodeError): 0x10000 overflows 16 bits
 * ```
 * @category decoding
 */
export const decode = (v: string): Result<Uint8Array<ArrayBuffer>, DecodeError> => {
  const rem = v.length % 3;
  if (rem === 1) return Result.err(new DecodeError({ message: "Invalid base45 length: length % 3 === 1" }));

  const out = new Uint8Array(Math.trunc(v.length / 3) * 2 + (rem === 2 ? 1 : 0));
  let o = 0;
  for (let i = 0; i < v.length; i += 3) {
    const group = Math.min(3, v.length - i);
    let n = 0;
    for (let k = group - 1; k >= 0; k--) {
      const d = valueAt(v, i + k);
      if (d === -1) {
        return Result.err(new DecodeError({ position: i + k, message: `Invalid base45 character at position ${i + k}` }));
      }
      n = n * 45 + d;
    }
    const max = group === 3 ? 0xffff : 0xff;
    if (n > max) {
      return Result.err(
        new DecodeError({ position: i, message: `Base45 value out of range at position ${i}: ${n} > 0x${max.toString(16)}` }),
      );
    }
    if (group === 3) {
      out[o++] = n >> 8;
      out[o++] = n & 0xff;
    } else {
      out[o++] = n;
    }
  }
  return Result.ok(out);
};

/**
 * Decode base45 to a UTF-8 string.
 *
 * @param v - Base45 text.
 * @returns `Ok` with the string, or `Err` with a {@link DecodeError} if the base45 is invalid or
 *   the bytes are not valid UTF-8.
 * @example
 * ```ts
 * Base45.decodeStr("QED8WEX0").unwrap(); // "ietf!"
 * ```
 * @category decoding
 */
export const decodeStr = (v: string): Result<string, DecodeError> =>
  decode(v).andThen((bytes) =>
    Utf8.decode(bytes).mapError((cause) => new DecodeError({ cause, message: "Invalid UTF-8" })),
  );
