/**
 * Secure randomness from Web Crypto. UUIDv7 and ULID are ordered within this
 * module instance. Their timestamp and incrementing suffix make them unsuitable
 * as secret tokens. For tokens, encode fresh random bytes.
 *
 * @example
 * ```ts
 * import { SecureRandom, Base64 } from "modus.ts";
 * const token = SecureRandom.randomBytes(32).map(Base64.encodeUrl).unwrap();
 * ```
 * @module
 */
import { random } from "../Bytes.ts";
import { Result, TaggedError } from "../internal/result.ts";
import { uniformInt } from "../internal/uniformInt.ts";
import { failure, type CryptoError } from "./internal.ts";
export { CryptoError } from "./internal.ts";

/**
 * A byte count or integer interval is invalid.
 * @category errors
 */
export class InvalidRangeError extends TaggedError("SecureRandom.InvalidRangeError")<{
  message: string;
}> {}

/**
 * Draw fresh random bytes. Large requests use multiple Web Crypto calls.
 *
 * @param size - Non-negative safe integer byte count.
 * @returns A new byte array, InvalidRangeError for invalid sizes, or CryptoError on provider failure.
 * @example
 * ```ts
 * SecureRandom.randomBytes(32).unwrap().length; // 32
 * ```
 * @category randomness
 */
export const randomBytes = (size: number): Result<Uint8Array<ArrayBuffer>, InvalidRangeError | CryptoError> => {
  if (!Number.isSafeInteger(size) || size < 0)
    return Result.err(new InvalidRangeError({ message: "Expected a non-negative safe integer size" }));
  try { return Result.ok(random(size)); }
  catch (cause) {
    if (cause instanceof RangeError) return Result.err(new InvalidRangeError({ message: "Unsupported byte count" }));
    return failure("randomBytes", cause);
  }
};

/** Keep small batches local to a single call, including any rejection retries. */
function words(size: number) {
  const buffer = new Uint32Array(size);
  let index = size;
  return () => {
    if (index === size) {
      globalThis.crypto.getRandomValues(buffer);
      index = 0;
    }
    return buffer[index++];
  };
}

/**
 * Sample uniformly from a safe integer interval using rejection sampling.
 *
 * @param min - Inclusive safe integer lower bound.
 * @param max - Safe integer upper bound, included by default.
 * @param options - Set halfOpen to exclude max.
 * @returns A random integer, InvalidRangeError for invalid or empty ranges, or CryptoError.
 * @example
 * ```ts
 * const die = SecureRandom.intBetween(1, 6).unwrap();
 * ```
 * @category randomness
 */
export const intBetween = (min: number, max: number, options?: { readonly halfOpen?: boolean }):
  Result<number, InvalidRangeError | CryptoError> => {
  const high = options?.halfOpen ? max - 1 : max;
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min > high)
    return Result.err(new InvalidRangeError({ message: "Expected a non-empty safe integer interval" }));
  try { return Result.ok(uniformInt(words(2), min, high)); }
  catch (cause) { return failure("intBetween", cause); }
};

/**
 * Shuffle a copy using Fisher–Yates and secure uniform integers.
 *
 * @param elements - Finite iterable to copy once.
 * @returns The shuffled array or a CryptoError if randomness is unavailable.
 * @example
 * ```ts
 * const cards = SecureRandom.shuffle(["A", "K", "Q"]).unwrap();
 * ```
 * @category randomness
 */
export function shuffle<T>(elements: Iterable<T>): Result<T[], CryptoError> {
  const copy = Array.from(elements);
  const word = words(Math.min(copy.length, 256));
  try {
    for (let i = copy.length - 1; i > 0; i--) {
      const j = uniformInt(word, 0, i);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return Result.ok(copy);
  } catch (cause) { return failure("shuffle", cause); }
}

/**
 * Generate a random version 4 UUID.
 *
 * @returns A lowercase, hyphenated UUID or a CryptoError.
 * @example
 * ```ts
 * SecureRandom.uuidV4().unwrap().length; // 36
 * ```
 * @category identifiers
 */
export const uuidV4 = (): Result<string, CryptoError> => {
  try { return Result.ok(globalThis.crypto.randomUUID()); }
  catch (cause) { return failure("uuidV4", cause); }
};

// Hold the last timestamp during clock rollback. Never wrap a suffix within a millisecond.
function ordered(bits: bigint, encode: (time: bigint, suffix: bigint) => string) {
  const mask = (1n << bits) - 1n;
  let last = -1;
  let suffix = 0n;
  return (): Result<string, CryptoError> => {
    try {
      const now = Date.now();
      if (!Number.isSafeInteger(now) || now < 0 || now >= 2 ** 48)
        throw new RangeError("Timestamp outside the 48-bit range");
      if (now > last) {
        const seed = globalThis.crypto.getRandomValues(new Uint8Array(10));
        suffix = BigInt("0x" + seed.toHex()) & mask;
        last = now;
      } else {
        if (suffix === mask) throw new RangeError("Identifier sequence exhausted");
        suffix++;
      }
      return Result.ok(encode(BigInt(last), suffix));
    } catch (cause) { return failure("ordered identifier", cause); }
  };
}

/**
 * Generate an RFC 9562 UUIDv7 with a millisecond timestamp and 74 suffix bits.
 * Values increase lexicographically even when the clock moves backward.
 *
 * @returns A lowercase UUID or a CryptoError for clock, sequence or randomness failures.
 * @example
 * ```ts
 * SecureRandom.uuidV7().unwrap()[14]; // "7"
 * ```
 * @category identifiers
 */
export const uuidV7 = ordered(74n, (time, suffix) => {
  const high = suffix >> 62n;
  const low = suffix & ((1n << 62n) - 1n);
  const id = (time << 80n) | (7n << 76n) | (high << 64n) | (2n << 62n) | low;
  const hex = id.toString(16).padStart(32, "0");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
});

const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/**
 * Generate a monotonic ULID with a 48-bit millisecond timestamp and 80 suffix bits.
 *
 * @returns 26 uppercase Crockford Base32 characters or a CryptoError.
 * @example
 * ```ts
 * SecureRandom.ulid().unwrap().length; // 26
 * ```
 * @category identifiers
 */
export const ulid = ordered(80n, (time, suffix) => {
  let id = (time << 80n) | suffix;
  let text = "";
  for (let i = 0; i < 26; i++, id >>= 5n) text = alphabet[Number(id & 31n)] + text;
  return text;
});
