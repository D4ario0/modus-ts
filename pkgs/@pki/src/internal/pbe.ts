import * as Utf8 from "modus.ts/Utf8";
import { Result } from "modus.ts/Result";
import { CryptoError } from "@modus.ts/crypto/CryptoError";
import { fail } from "@modus.ts/crypto/internal";
import * as Der from "../Der.ts";
import { rc2Cbc, tripleDesCbc } from "./cipher.ts";
import { deriveKey } from "./kdf.ts";
import { aesCbc, pbkdf2, sha1, sha256 } from "./primitives.ts";
import { sequence } from "./asn1.ts";
import { Oid } from "./oid.ts";

type Decrypt = (key: Uint8Array, iv: Uint8Array, data: Uint8Array) => Result<Uint8Array, CryptoError>;
export interface Provider {
  aes: Decrypt;
  tripleDes?: Decrypt;
  pbkdf2: (hash: "SHA-1" | "SHA-256", password: Uint8Array,
    options: { salt: Uint8Array; iterations: number; length: number }) => Result<Uint8Array, CryptoError>;
}

export const invalid = (detail: string, operation = "Pkcs12.parse") => fail(operation, "InvalidArgument", detail);
export const unsupported = (oid: string, operation = "Pkcs12.parse") =>
  fail(operation, "UnsupportedAlgorithm", "Unsupported algorithm " + oid);

// Bound both individual counts and the aggregate work for files with many encrypted bags.
export function roundBudget(operation = "Pkcs12.parse") {
  let remaining = 8_000_000;
  return function rounds(field: Der.Element | undefined, blocks: number) {
    if (!field) return Result.ok(1);
    if (field.content.length > 4) return invalid("Iteration count out of range", operation);
    return Der.integer(field).flatMap(n => {
      if (n < 1n || n > 2_000_000n) return invalid("Iteration count out of range", operation);
      remaining -= Number(n) * blocks;
      return remaining < 0 ? invalid("PKCS#12 derivation budget exceeded", operation) : Result.ok(Number(n));
    });
  };
}

export function derivations(provider: Provider, password: string | null, operation = "Pkcs12.parse") {
  const rounds = roundBudget(operation);
  const tripleDes: Decrypt = provider.tripleDes ?? ((key, iv, data) =>
    tripleDesCbc(key, iv).flatMap(box => box.decrypt(data)));
  const rc2: Decrypt = (key, iv, data) => rc2Cbc(key, iv).flatMap(box => box.decrypt(data));
  // Bad padding after a successful key derivation means a wrong key or damaged ciphertext.
  const opened = (result: Result<Uint8Array, CryptoError>) => result.mapError(cause => new CryptoError({
    operation, kind: "DecryptionFailed", cause, message: `${operation}: Decryption failed`,
  }));

  function legacy(params: Der.Element, data: Uint8Array, length: number, decrypt: Decrypt) {
    return Result.gen(function* () {
      const [s, count] = yield* sequence(params, 2);
      const salt = yield* Der.octets(s);
      const iterations = yield* rounds(count, Math.ceil(length / sha1.outputLen) + 1);
      const key = yield* deriveKey(sha1, password, { salt, iterations, purpose: "key", length });
      const iv = deriveKey(sha1, password, { salt, iterations, purpose: "iv", length: 8 });
      if (!iv.ok) {
        key.fill(0);
        return iv;
      }
      try {
        return opened(decrypt(key, iv.value, data));
      } finally {
        key.fill(0);
        iv.value.fill(0);
      }
    });
  }

  function decrypt(identifier: Der.Element, data: Uint8Array) {
    return Result.gen(function* () {
      const [id, params] = yield* sequence(identifier, 2);
      const oid = yield* Der.oid(id);
      switch (oid) {
        case Oid.pbeSha1TripleDes: return legacy(params, data, 24, tripleDes);
        case Oid.pbeSha1TwoKeyTripleDes: return legacy(params, data, 16, tripleDes);
        case Oid.pbeSha1Rc2_128: return legacy(params, data, 16, rc2);
        case Oid.pbeSha1Rc2_40: return legacy(params, data, 5, rc2);
        case Oid.pbes2: break;
        default: return unsupported(oid, operation);
      }

      const [kdf, cipher] = yield* sequence(params, 2);
      const [kdfId, options] = yield* sequence(kdf, 2);
      const kdfOid = yield* Der.oid(kdfId);
      if (kdfOid !== Oid.pbkdf2) return unsupported(kdfOid, operation);
      const [cipherId, vector] = yield* sequence(cipher, 2);
      const cipherOid = yield* Der.oid(cipherId);
      const triple = cipherOid === Oid.tripleDesCbc;
      const length = cipherOid === Oid.aes128Cbc ? 16 : cipherOid === Oid.aes192Cbc || triple ? 24
        : cipherOid === Oid.aes256Cbc ? 32 : 0;
      const open = triple ? tripleDes : provider.aes;
      if (!length) return unsupported(cipherOid, operation);
      const iv = yield* Der.octets(vector);
      if (iv.length !== (triple ? 8 : 16)) return invalid("Invalid CBC IV", operation);
      const [s, count, ...rest] = yield* sequence(options, 2, 4);
      const salt = yield* Der.octets(s);
      if (salt.length > 65536) return invalid("PBKDF2 salt too large", operation);
      if (rest[0]?.tag === 2) {
        const size = yield* Der.integer(rest.shift()!);
        if (size !== BigInt(length)) return invalid("Inconsistent PBKDF2 key length", operation);
      }
      if (rest.length > 1) return invalid("Unexpected PBKDF2 fields", operation);
      let prf: string = Oid.hmacSha1;
      if (rest.length) {
        const [type, param] = yield* sequence(rest[0], 1, 2);
        if (param && param.tag !== 5) return invalid("Invalid PRF parameters", operation);
        prf = yield* Der.oid(type);
      }
      const hash = prf === Oid.hmacSha1 ? sha1 : prf === Oid.hmacSha256 ? sha256 : undefined;
      if (!hash) return unsupported(prf, operation);
      const iterations = yield* rounds(count, Math.ceil(length / hash.outputLen));
      const pass = Utf8.encode(password ?? "");
      const derived = provider.pbkdf2(hash === sha1 ? "SHA-1" : "SHA-256", pass, { salt, iterations, length });
      pass.fill(0);
      if (!derived.ok) return derived;
      try {
        return opened(open(derived.value, iv, data));
      } finally {
        derived.value.fill(0);
      }
    });
  }
  return { rounds, decrypt };
}

/** Pure TypeScript AES and PBKDF2, used by the portable readers. */
export const portable: Provider = {
  aes: (key, iv, data) => aesCbc(key, iv).flatMap(cipher => cipher.decrypt(data)),
  pbkdf2: (hash, password, options) => pbkdf2(hash === "SHA-1" ? sha1 : sha256, password, options),
};
