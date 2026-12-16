/**
 * Byte-array utilities over `Uint8Array`, which has no concat, comparison or search of its own.
 * Text conversion lives in `Utf8`, and text encodings of bytes in `Base64` and `Hex`.
 *
 * Every function that returns bytes returns `Uint8Array<ArrayBuffer>`, backed by a plain
 * `ArrayBuffer`. That is what WebCrypto (`crypto.subtle`) and other `BufferSource` APIs accept;
 * the wider `Uint8Array<ArrayBufferLike>` (which may be backed by a `SharedArrayBuffer`) is not.
 * Inputs accept any `Uint8Array`.
 *
 * Searches return undefined on a miss. Random generation returns a Result.
 *
 * @example
 * ```ts
 * import { Bytes } from "modus.ts";
 *
 * const msg = Bytes.concat(new TextEncoder().encode("id:"), Bytes.random(16).getOrThrow());
 * const digest = await crypto.subtle.digest("SHA-256", msg); // no cast needed
 * digest.byteLength; // 32
 * ```
 *
 * @module
 */

import { Result, TaggedError } from "../Result/Result.ts";
import { isSafeInteger } from "../Num/Num.ts";

export class RandomBytesError extends /* @__PURE__ */ TaggedError("Bytes.RandomBytesError")<{
  size: number;
  message: string;
  cause?: unknown;
}> {}

/** Return secure bytes or a typed length, allocation or host randomness failure. */
export function random(n: number): Result<Uint8Array<ArrayBuffer>, RandomBytesError> {
  if (!isSafeInteger(n) || n < 0)
    return Result.error(new RandomBytesError({size: n, message: "Expected a non-negative safe integer byte count"}));
  return Result.try(() => {
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i += 65536) crypto.getRandomValues(out.subarray(i, i + 65536));
    return out;
  }, cause => new RandomBytesError({size: n, message: "Secure byte generation failed", cause}));
}

/**
 * Join byte arrays into one new array, with a single allocation.
 *
 * @param parts - Any number of arrays, including none.
 * @returns The concatenation (a copy; the inputs are untouched).
 * @example
 * ```ts
 * Array.from(Bytes.concat(new Uint8Array([1]), new Uint8Array([2, 3]))); // [1, 2, 3]
 * ```
 * @category building
 */
export const concat = (...parts: ReadonlyArray<Uint8Array>): Uint8Array<ArrayBuffer> => {
  let length = 0;
  for (const p of parts) length += p.length;
  const out = new Uint8Array(length);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

/**
 * A copy of a range. Changing the result does not change `v`. For a window onto the same memory,
 * use {@link view}.
 *
 * @param v - The source.
 * @param start - First index (default 0). Negative counts from the end.
 * @param end - Index after the last (default the length). Negative counts from the end.
 * @example
 * ```ts
 * const bytes = new Uint8Array([1, 2, 3, 4]);
 * const copy = Bytes.slice(bytes, 1, 3); // [2, 3]
 * copy[0] = 9;                            // bytes is unchanged
 * ```
 * @category building
 */
export const slice = (v: Uint8Array, start?: number, end?: number): Uint8Array<ArrayBuffer> =>
  new Uint8Array(v.subarray(start, end));

/**
 * A window onto the same memory (no copy): writes through the view change `v`. For an
 * independent array, use {@link slice}.
 *
 * @param v - The source.
 * @param start - First index (default 0). Negative counts from the end.
 * @param end - Index after the last (default the length). Negative counts from the end.
 * @example
 * ```ts
 * const bytes = new Uint8Array([1, 2, 3, 4]);
 * const window = Bytes.view(bytes, 1, 3); // [2, 3], sharing memory
 * window[0] = 9;                          // bytes is now [1, 9, 3, 4]
 * ```
 * @category building
 */
export const view = (
  v: Uint8Array<ArrayBuffer>,
  start?: number,
  end?: number,
): Uint8Array<ArrayBuffer> => v.subarray(start, end);

// -- comparing ---------------------------------------------------------------

/**
 * Whether two arrays have the same length and contents. Returns as soon as a difference is
 * found, so its timing depends on the data: **do not use it to compare secrets** (MACs, tokens,
 * digests). Use {@link equalsConstantTime}.
 *
 * @example
 * ```ts
 * Bytes.equals(new Uint8Array([1, 2]), new Uint8Array([1, 2])); // true
 * ```
 * @category comparing
 */
export const equals = (a: Uint8Array, b: Uint8Array): boolean => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

/**
 * Whether two arrays have the same length and contents, without an early exit: when the lengths
 * match, every byte is examined regardless of where a difference is, so the time does not reveal
 * how much of a secret was guessed right. Differing lengths return `false` immediately, so
 * lengths are treated as public.
 *
 * This is a best-effort JavaScript implementation: it removes the data-dependent branch, but a
 * JIT gives no hard guarantee. Prefer a platform primitive (`crypto.subtle.timingSafeEqual`
 * where available, or verifying a MAC with `crypto.subtle.verify`) when you have one.
 *
 * @example
 * ```ts
 * Bytes.equalsConstantTime(new Uint8Array([1, 2]), new Uint8Array([1, 3])); // false
 * ```
 * @category comparing
 */
export const equalsConstantTime = (a: Uint8Array, b: Uint8Array): boolean => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
};

/**
 * Lexicographic order by unsigned byte value; a prefix sorts before the longer array.
 *
 * @returns `-1` if `a < b`, `0` if equal, `1` if `a > b`. Usable as an `Array#sort` comparator.
 * @example
 * ```ts
 * Bytes.compare(new Uint8Array([1, 2]), new Uint8Array([1, 3])); // -1
 * ```
 * @category comparing
 */
export const compare = (a: Uint8Array, b: Uint8Array): -1 | 0 | 1 => {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    if (a[i]! !== b[i]!) return a[i]! < b[i]! ? -1 : 1;
  }
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
};

// -- searching ---------------------------------------------------------------

/**
 * Whether `v` begins with `prefix`. An empty prefix always matches.
 *
 * @example
 * ```ts
 * Bytes.startsWith(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2])); // true
 * ```
 * @category searching
 */
export const startsWith = (v: Uint8Array, prefix: Uint8Array): boolean =>
  prefix.length <= v.length && matchesAt(v, prefix, 0);

/**
 * Whether `v` ends with `suffix`. An empty suffix always matches.
 *
 * @example
 * ```ts
 * Bytes.endsWith(new Uint8Array([1, 2, 3]), new Uint8Array([2, 3])); // true
 * ```
 * @category searching
 */
export const endsWith = (v: Uint8Array, suffix: Uint8Array): boolean =>
  suffix.length <= v.length && matchesAt(v, suffix, v.length - suffix.length);

/**
 * The index of the first occurrence of `needle` in `v` at or after `from`, or `undefined`. An empty
 * needle matches at `from` (clamped to the length). Overlapping matches are found.
 *
 * @param v - The bytes to search.
 * @param needle - The byte sequence to look for.
 * @param from - Where to start (default 0). Negative counts from the end.
 * @example
 * ```ts
 * Bytes.indexOf(new Uint8Array([1, 2, 1, 2, 3]), new Uint8Array([1, 2, 3])); // 2
 * ```
 * @category searching
 */
export const indexOf = (v: Uint8Array, needle: Uint8Array, from = 0): number | undefined => {
  const start = from < 0 ? Math.max(0, v.length + from) : Math.min(from, v.length);
  if (needle.length === 0) return start;
  const first = needle[0]!;
  const last = v.length - needle.length;
  // The native single-byte indexOf skips ahead; compare the rest only at candidates.
  for (let i = v.indexOf(first, start); i !== -1 && i <= last; i = v.indexOf(first, i + 1)) {
    if (matchesAt(v, needle, i)) return i;
  }
  return undefined;
};

const matchesAt = (v: Uint8Array, part: Uint8Array, at: number): boolean => {
  for (let i = 0; i < part.length; i++) if (v[at + i] !== part[i]) return false;
  return true;
};

/**
 * Read an unsigned big-endian integer. Empty input represents zero.
 * @example
 * ```ts
 * Bytes.toBigInt(Uint8Array.of(1, 0)); // 256n
 * ```
 * @category conversion
 */
export const toBigInt = (bytes: Uint8Array): bigint =>
  bytes.length === 0 ? 0n : BigInt("0x" + bytes.toHex());
