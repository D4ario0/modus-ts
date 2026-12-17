/**
 * Salted PBKDF2-SHA-256 password records. Store the entire returned string.
 * Verification accepts only this module's versioned format and bounded work factor.
 * @example
 * ```ts
 * import { Password } from "@modus.ts/crypto";
 *
 * const record = await Password.hash("example passphrase");
 * if (record.ok) {
 *   const match = await Password.verify("different", record.value);
 *   if (match.ok) console.log(match.value); // false
 * }
 * ```
 * @module
 */
import * as Bytes from "modus.ts/Bytes";
import * as Str from "modus.ts/Str";
import * as Num from "modus.ts/Num";
import * as Base64 from "modus.ts/Base64";
import { Result } from "modus.ts/Result";
import type { Redacted } from "modus.ts/Redacted";
import { fail, provide, unredact } from "../internal.ts";
import { pbkdf2 } from "./Kdf.ts";

const minimum = 600_000;
const maximum = 2_000_000;

function derive(operation: string, password: string, salt: Uint8Array, iterations: number, provider: Crypto) {
  // TextEncoder replaces unpaired surrogates, which would collapse distinct passwords.
  return Str.isWellFormed(password)
    ? pbkdf2(password, { salt, iterations, provider })
    : fail(operation, "InvalidArgument", "Malformed Unicode password");
}

/**
 * Hash a UTF-8 password, plain or wrapped in `Redacted`, using a fresh 16-byte salt. The iteration count defaults to 600,000 and may range from 600,000 to 2,000,000.
 *
 * @returns A versioned record or a `CryptoError`. Malformed Unicode and out-of-range iteration counts give `InvalidArgument`.
 * @category authentication
 */
export const hash = (password: string | Redacted<string>, options: { iterations?: number; provider?: Crypto } = {}) =>
  Result.gen(async function* () {
    const web = yield* provide("Password.hash", options.provider);
    const iterations = options.iterations ?? minimum;
    if (!Num.isSafeInteger(iterations) || !Num.isBetween(iterations, { min: minimum, max: maximum })) {
      return fail("Password.hash", "InvalidArgument", "Invalid password work factor");
    }
    const salt = web.getRandomValues(new Uint8Array(16));
    const bytes = yield* derive("Password.hash", unredact(password), salt, iterations, web);
    return Result.ok(
      ["", "modus", "v1", "pbkdf2-sha256", iterations, Base64.encodeUrl(salt), Base64.encodeUrl(bytes)].join("$"),
    );
  });

function decode(value: string) {
  const result = Base64.decodeUrlCanonical(value);
  return result.ok ? result : fail("Password.verify", "InvalidPasswordHash", "Invalid password record");
}

/**
 * Check a password, plain or wrapped in `Redacted`, against a stored record.
 *
 * @returns `Ok(true)` for a match, `Ok(false)` for a mismatch or a `CryptoError` for provider failure,
 *   an invalid record (`InvalidPasswordHash`) or malformed Unicode in the password (`InvalidArgument`).
 * @category authentication
 */
export const verify = (password: string | Redacted<string>, record: string, provider?: Crypto) =>
  Result.gen(async function* () {
    const web = yield* provide("Password.verify", provider);
    const match = /^\$modus\$v1\$pbkdf2-sha256\$([1-9]\d{5,6})\$([\w-]{22})\$([\w-]{43})$/.exec(record);
    if (!match) return fail("Password.verify", "InvalidPasswordHash", "Invalid password record");
    const iterations = Number(match[1]);
    if (iterations < minimum || iterations > maximum) return fail("Password.verify", "InvalidPasswordHash", "Invalid password record");
    const expected = yield* decode(match[3]);
    const salt = yield* decode(match[2]);
    const actual = yield* derive("Password.verify", unredact(password), salt, iterations, web);
    return Result.ok(Bytes.equalsConstantTime(actual, expected));
  });
