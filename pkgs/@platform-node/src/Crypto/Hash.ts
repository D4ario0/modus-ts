/**
 * Digests on `node:crypto`. SHA-1 and MD5 are legacy: use them only for formats that require them.
 *
 * @example
 * ```ts
 * import { Hash } from "@modus.ts/node/Crypto";
 *
 * Hash.digest("SHA-256", "abc").map(bytes => bytes.toHex());
 * ```
 * @module
 */
import { createHash } from "node:crypto";
import { plain, node, type Input } from "./internal.ts";

const names = {
  "SHA-1": "sha1", "SHA-256": "sha256", "SHA-384": "sha384", "SHA-512": "sha512",
  "SHA3-256": "sha3-256", "SHA3-512": "sha3-512", MD5: "md5", RIPEMD160: "ripemd160",
} as const;

/** Supported digests. `SHA-1`, `MD5` and `RIPEMD160` are legacy. */
export type Algorithm = keyof typeof names;

/** Node's name for an algorithm, shared with the other modules. @internal */
export const nameOf = (algorithm: Algorithm): string => names[algorithm];

/**
 * Hash a message. Text is UTF-8.
 * @category hashing
 */
export const digest = (algorithm: Algorithm, data: Input) =>
  node("digest", () => plain(createHash(names[algorithm]).update(data).digest()), "InvalidArgument");
