/**
 * Key derivation on `node:crypto`: HKDF, PBKDF2 and scrypt.
 * @module
 */
import { hkdfSync, pbkdf2Sync, scryptSync } from "node:crypto";
import { nameOf, type Algorithm } from "./Hash.ts";
import { node, plain, type Input } from "./internal.ts";

/** HKDF (RFC 5869). `length` is the output size in bytes. */
export const hkdf = (
  algorithm: Algorithm, key: Input,
  options: { length: number; salt?: Input; info?: Input },
) => node("hkdf", () =>
  plain(new Uint8Array(hkdfSync(nameOf(algorithm), key, options.salt ?? "", options.info ?? "", options.length))),
  "InvalidArgument");

/** PBKDF2 (RFC 8018). */
export const pbkdf2 = (
  algorithm: Algorithm, password: Input,
  options: { salt: Input; iterations: number; length: number },
) => node("pbkdf2", () =>
  plain(pbkdf2Sync(password, options.salt, options.iterations, options.length, nameOf(algorithm))),
  "InvalidArgument");

/** scrypt (RFC 7914). Defaults: N = 2^15, r = 8, p = 1. */
export const scrypt = (
  password: Input,
  options: { salt: Input; length: number; N?: number; r?: number; p?: number },
) => node("scrypt", () =>
  plain(scryptSync(password, options.salt, options.length, {
    N: options.N ?? 2 ** 15, r: options.r ?? 8, p: options.p ?? 1, maxmem: 256 * (options.N ?? 2 ** 15) * (options.r ?? 8),
  })),
  "InvalidArgument");
