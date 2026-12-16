/**
 * Synchronous hashing on pure TypeScript implementations. Every hash is a {@link Hasher}: call it
 * with bytes or text for a one-shot digest, or use `create()` to feed data in pieces.
 *
 * @example
 * ```ts
 * import { Hash } from "@modus.ts/crypto/Sync";
 *
 * const tag = Hash.sha256("hello");           // Uint8Array(32)
 * const same = Hash.sha256.create()
 *   .update("hel").flatMap(h => h.update("lo")).flatMap(h => h.digest());
 * ```
 * @module
 */
import * as Utf8 from "modus.ts/Utf8";
import { Result } from "modus.ts/Result";
import { fail, type CryptoError } from "../internal.ts";
import type { CHash } from "@noble/hashes/utils.js";
import { sha256 as nobleSha256, sha384 as nobleSha384, sha512 as nobleSha512 } from "@noble/hashes/sha2.js";
import { sha3_256 as nobleSha3_256, sha3_512 as nobleSha3_512 } from "@noble/hashes/sha3.js";
import { blake2b as nobleBlake2b, blake2s as nobleBlake2s } from "@noble/hashes/blake2.js";
import { blake3 as nobleBlake3 } from "@noble/hashes/blake3.js";

/** Text is encoded as UTF-8. Bytes are used as they are. */
export type Input = string | Uint8Array;

/** @internal */
export const bytes = (v: Input): Uint8Array => (typeof v === "string" ? Utf8.encode(v) : v);

/** Feed data in any chunking, then finish once. */
export interface Incremental {
  /** Append a chunk and return this hash, or a `CryptoError` if already finalized. */
  update(data: Input): Result<Incremental, CryptoError>;
  /** Return the digest once. Later calls return a `CryptoError` with reason `InvalidArgument`. */
  digest(): Result<Uint8Array<ArrayBuffer>, CryptoError>;
}

/** A hash function. Call it for a one-shot digest. */
export interface Hasher {
  (data: Input): Uint8Array<ArrayBuffer>;
  /** Digest size in bytes. */
  readonly outputLen: number;
  /** Internal block size in bytes, which HMAC needs. */
  readonly blockLen: number;
  /** Start an incremental hash. */
  create(): Incremental;
  /** @internal The underlying implementation. */
  readonly raw: CHash;
}

/** Adapt an implementation to the shared interface. @internal */
export function hasher(raw: CHash): Hasher {
  return Object.assign((data: Input) => raw(bytes(data)), {
    outputLen: raw.outputLen,
    blockLen: raw.blockLen,
    raw,
    create(): Incremental {
      const state = raw.create();
      let finished = false;
      const incremental: Incremental = {
        update(data) {
          if (finished) return fail("Sync.Hash.update", "InvalidArgument", "Hash already finalized");
          state.update(bytes(data));
          return Result.ok(incremental);
        },
        digest() {
          if (finished) return fail("Sync.Hash.digest", "InvalidArgument", "Hash already finalized");
          finished = true;
          return Result.ok(state.digest() as Uint8Array<ArrayBuffer>);
        },
      };
      return incremental;
    },
  });
}

/**
 * Compute a 32-byte SHA-256 digest.
 * @category hashing
 */
export const sha256: Hasher = /* @__PURE__ */ hasher(nobleSha256);
/**
 * Compute a 48-byte SHA-384 digest.
 * @category hashing
 */
export const sha384: Hasher = /* @__PURE__ */ hasher(nobleSha384);
/**
 * Compute a 64-byte SHA-512 digest.
 * @category hashing
 */
export const sha512: Hasher = /* @__PURE__ */ hasher(nobleSha512);
/**
 * Compute a 32-byte SHA3-256 digest.
 * @category hashing
 */
export const sha3_256: Hasher = /* @__PURE__ */ hasher(nobleSha3_256);
/**
 * Compute a 64-byte SHA3-512 digest.
 * @category hashing
 */
export const sha3_512: Hasher = /* @__PURE__ */ hasher(nobleSha3_512);
/**
 * Compute a 64-byte BLAKE2b digest.
 * @category hashing
 */
export const blake2b: Hasher = /* @__PURE__ */ hasher(nobleBlake2b);
/**
 * Compute a 32-byte BLAKE2s digest.
 * @category hashing
 */
export const blake2s: Hasher = /* @__PURE__ */ hasher(nobleBlake2s);
/**
 * Compute a 32-byte BLAKE3 digest.
 * @category hashing
 */
export const blake3: Hasher = /* @__PURE__ */ hasher(nobleBlake3);
