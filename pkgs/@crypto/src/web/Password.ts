/**
 * Salted PBKDF2-SHA-256 password records. Store the entire returned string.
 * Verification accepts only this module's versioned format and bounded work factor.
 * @example
 * ```ts
 * import { Password } from "@modus.ts/crypto";
 * const record = (await Password.hash(password)).getOrThrow();
 * const matches = await Password.verify(candidate, record);
 * ```
 * @module
 */
import * as Base64 from "@modus.ts/encoding/Base64";
import { Result } from "modus.ts/Result";
import { fail, provide } from "../internal.ts";
import { pbkdf2 } from "./Kdf.ts";

const minimum = 600_000;
const maximum = 2_000_000;

function derive(operation: string, password: string, salt: Uint8Array, iterations: number, provider: Crypto) {
  // TextEncoder replaces unpaired surrogates, which would collapse distinct passwords.
  return password.isWellFormed()
    ? pbkdf2(password, { salt, iterations, provider })
    : fail(operation, "InvalidArgument", "Malformed Unicode password");
}

/** Hash a UTF-8 password using a fresh 16-byte salt and 600,000 to 2,000,000 iterations. */
export const hash = (password: string, options: { iterations?: number; provider?: Crypto } = {}) =>
  Result.gen(async function* () {
    const web = yield* provide("Password.hash", options.provider);
    const iterations = options.iterations ?? minimum;
    if (!Number.isSafeInteger(iterations) || iterations < minimum || iterations > maximum) {
      return fail("Password.hash", "InvalidArgument", "Invalid password work factor");
    }
    const salt = web.getRandomValues(new Uint8Array(16));
    const bytes = yield* derive("Password.hash", password, salt, iterations, web);
    return Result.ok(
      ["", "modus", "v1", "pbkdf2-sha256", iterations, Base64.encodeUrl(salt), Base64.encodeUrl(bytes)].join("$"),
    );
  });

function decode(value: string) {
  const result = Base64.decodeUrl(value);
  return result.isOk() && Base64.encodeUrl(result.value) === value ? Result.ok(result.value) : fail("Password.verify", "InvalidPasswordHash", "Invalid password record");
}

/** Return Ok(false) for a mismatch or Err for a malformed or unsupported record. */
export const verify = (password: string, record: string, provider?: Crypto) =>
  Result.gen(async function* () {
    const web = yield* provide("Password.verify", provider);
    const match = /^\$modus\$v1\$pbkdf2-sha256\$([1-9]\d{5,6})\$([\w-]{22})\$([\w-]{43})$/.exec(record);
    if (!match) return fail("Password.verify", "InvalidPasswordHash", "Invalid password record");
    const iterations = Number(match[1]);
    if (iterations < minimum || iterations > maximum) return fail("Password.verify", "InvalidPasswordHash", "Invalid password record");
    const expected = yield* decode(match[3]);
    const salt = yield* decode(match[2]);
    const actual = yield* derive("Password.verify", password, salt, iterations, web);
    let difference = 0;
    for (let i = 0; i < expected.length; i++) difference |= actual[i] ^ expected[i];
    return Result.ok(difference === 0);
  });
