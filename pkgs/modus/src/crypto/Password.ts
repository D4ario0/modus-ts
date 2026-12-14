/**
 * Salted PBKDF2-SHA-256 password records. Store the entire returned string.
 * Verification accepts only this module's versioned format and bounded work factor.
 * @example
 * ```ts
 * import { Password } from "modus.ts";
 * const record = (await Password.hash(password)).unwrap();
 * const matches = await Password.verify(candidate, record);
 * ```
 * @module
 */
import * as Base64 from "../encoding/Base64.ts";
import { run, ValidationError } from "./internal.ts";
import { pbkdf2 } from "./Kdf.ts";

const minimum = 600_000;
const maximum = 2_000_000;

async function derive(password: string, salt: Uint8Array, iterations: number, provider: Crypto) {
  // TextEncoder replaces unpaired surrogates, which would collapse distinct passwords.
  if (!password.isWellFormed()) throw new ValidationError("InvalidArgument", "Malformed Unicode password");
  const result = await pbkdf2(password, { salt, iterations, provider });
  if (result.isErr()) throw result.error.cause;
  return result.value;
}

/** Hash a UTF-8 password using a fresh 16-byte salt and 600,000 to 2,000,000 iterations. */
export const hash = (password: string, options: { iterations?: number; provider?: Crypto } = {}) =>
  run("Password.hash", async web => {
    const iterations = options.iterations ?? minimum;
    if (!Number.isSafeInteger(iterations) || iterations < minimum || iterations > maximum)
      throw new ValidationError("InvalidArgument", "Invalid password work factor");
    const salt = web.getRandomValues(new Uint8Array(16));
    const bytes = await derive(password, salt, iterations, web);
    return ["", "modus", "v1", "pbkdf2-sha256", iterations, Base64.encodeUrl(salt), Base64.encodeUrl(bytes)].join("$");
  }, options.provider);

function invalid(): never {
  throw new ValidationError("InvalidPasswordHash", "Invalid password record");
}

function decode(value: string) {
  const result = Base64.decodeUrl(value);
  if (result.isErr() || Base64.encodeUrl(result.value) !== value) return invalid();
  return result.value;
}

/** Return Ok(false) for a mismatch or Err for a malformed or unsupported record. */
export const verify = (password: string, record: string, provider?: Crypto) =>
  run("Password.verify", async web => {
    const match = /^\$modus\$v1\$pbkdf2-sha256\$([1-9]\d{5,6})\$([\w-]{22})\$([\w-]{43})$/.exec(record);
    if (!match) return invalid();
    const iterations = Number(match[1]);
    if (iterations < minimum || iterations > maximum) return invalid();
    const expected = decode(match[3]);
    const actual = await derive(password, decode(match[2]), iterations, web);
    let difference = 0;
    for (let i = 0; i < expected.length; i++) difference |= actual[i] ^ expected[i];
    return difference === 0;
  }, provider);
