/** Shared, password-integrity PFX reader. @internal */
import { Result } from "modus.ts/Result";
import { CryptoError, fail } from "@modus.ts/crypto/internal";
import * as Der from "../Der.ts";
import { deriveKey } from "./kdf.ts";
import { sha1, sha256, verify } from "./primitives.ts";
import { sequence } from "./asn1.ts";
import { Oid } from "./oid.ts";
import { derivations, invalid, roundBudget, unsupported, type Provider } from "./pbe.ts";

/** One key or certificate bag from a PFX, with its attributes. */
export interface Bag {
  /** Unencrypted PKCS#8 private key or DER X.509 certificate. */
  readonly value: Uint8Array;
  /** The friendlyName attribute, a label shown by keychains. */
  readonly friendlyName?: string;
  /** The localKeyId attribute, which pairs a key with its certificate. */
  readonly localKeyId?: Uint8Array;
}

/** Every key and certificate bag in a PFX, in file order. Nothing in it is trusted. */
export interface Contents {
  /** Private key bags, decrypted. */
  readonly keys: readonly Bag[];
  /** Certificate bags. */
  readonly certificates: readonly Bag[];
}

const embedded = (data: Uint8Array) => Der.parse(data, { encoding: "ber" });

function contentInfo(element: Der.Element) {
  return Result.gen(function* () {
    const [type, wrapper] = yield* sequence(element, 2);
    const oid = yield* Der.oid(type);
    const content = yield* Der.explicit(wrapper, 0);
    return Result.ok({ oid, content });
  });
}

function attributes(set?: Der.Element) {
  return Result.gen(function* () {
    const info: { friendlyName?: string; localKeyId?: Uint8Array } = {};
    if (!set) return Result.ok(info);
    if (set.tag !== 0x31) return invalid("Expected bag attributes");
    const list = yield* Der.children(set);
    for (const attribute of list) {
      const [id, values] = yield* sequence(attribute, 2);
      const oid = yield* Der.oid(id);
      if (values.tag !== 0x31) return invalid("Expected attribute values");
      if (oid !== Oid.friendlyName && oid !== Oid.localKeyId) continue;
      const entries = yield* Der.children(values);
      if (entries.length !== 1) return invalid("Expected one attribute value");
      const [value] = entries;
      if (oid === Oid.localKeyId) {
        if (info.localKeyId) return invalid("Duplicate localKeyId");
        info.localKeyId = new Uint8Array(yield* Der.octets(value));
      } else {
        if (value.tag !== 30 || info.friendlyName !== undefined) return invalid("Invalid friendlyName");
        info.friendlyName = yield* Result.try(
          () => new TextDecoder("utf-16be", { fatal: true }).decode(value.content),
          () => new Der.MalformedDer({ offset: value.offset, message: "Malformed BMPString" }),
        );
      }
    }
    return Result.ok(info);
  });
}

// CMS encryptedContent is [0] IMPLICIT OCTET STRING, possibly chunked in BER.
function encryptedBytes(element: Der.Element) {
  if (element.tag === 0x80) return Result.ok(element.content);
  if (element.tag !== 0xa0) return invalid("Expected encrypted content");
  const encoded = new Uint8Array(element.raw);
  encoded[0] = 0x24;
  return embedded(encoded).flatMap(Der.octets);
}

// Native readers can accept a PFX without integrity protection. Require the
// same authenticated envelope and MAC work limit before either implementation.
function envelope(bytes: Uint8Array, rounds: ReturnType<typeof roundBudget>) {
  return Result.gen(function* () {
    const pfx = yield* embedded(bytes);
    const [version, auth, mac] = yield* sequence(pfx, 3);
    if ((yield* Der.integer(version)) !== 3n) return invalid("Expected PFX version 3");
    const safe = yield* contentInfo(auth);
    if (safe.oid !== Oid.data) return unsupported(safe.oid);
    const data = yield* Der.octets(safe.content);
    const [digest, s, count] = yield* sequence(mac, 2, 3);
    const [identifier, expected] = yield* sequence(digest, 2);
    const [id, params] = yield* sequence(identifier, 1, 2);
    const oid = yield* Der.oid(id);
    const hash = oid === Oid.sha1 ? sha1 : oid === Oid.sha256 ? sha256 : undefined;
    if (!hash) return unsupported(oid);
    if (params && params.tag !== 5) return invalid("Invalid MAC digest parameters");
    const salt = yield* Der.octets(s);
    const tag = yield* Der.octets(expected);
    const iterations = yield* rounds(count, 1);
    if (salt.length > 65536) return invalid("MAC salt too large");
    if (tag.length !== hash.outputLen) return invalid("Invalid MAC length");
    return Result.ok({ hash, salt, iterations, data, tag });
  });
}

function parseError(error: CryptoError | Der.MalformedDer) {
  return error instanceof CryptoError ? error : new CryptoError({
    operation: "Pkcs12.parse", kind: "InvalidArgument", cause: error, message: error.message,
  });
}

function inputTooLarge(bytes: Uint8Array, password: string | null) {
  return bytes.length > 16 * 1024 * 1024 || (password?.length ?? 0) > 65536;
}

export function checkEnvelope(bytes: Uint8Array, password: string) {
  if (inputTooLarge(bytes, password)) return invalid("PKCS#12 input too large");
  return envelope(bytes, roundBudget()).map(() => undefined).mapError(parseError);
}

export function reader(provider: Provider) {
  return function parse(bytes: Uint8Array, password: string | null): Result<Contents, CryptoError> {
    if (inputTooLarge(bytes, password))
      return invalid("PKCS#12 input too large");
    const { rounds, decrypt } = derivations(provider, password);
    const keys: Bag[] = [];
    const certificates: Bag[] = [];

    function bags(root: Der.Element, depth: number): Result<void, CryptoError | Der.MalformedDer> {
      return Result.gen(function* () {
        if (depth > 4) return invalid("SafeContents nesting exceeds four levels");
        const entries = yield* sequence(root, 0, Infinity);
        for (const entry of entries) {
          const [type, wrapper, attrs] = yield* sequence(entry, 2, 3);
          const oid = yield* Der.oid(type);
          const value = yield* Der.explicit(wrapper, 0);
          const info = yield* attributes(attrs);
          switch (oid) {
            case Oid.keyBag:
              if (value.tag !== 0x30) return invalid("Expected PrivateKeyInfo");
              keys.push({ ...info, value: new Uint8Array(value.raw) });
              break;
            case Oid.shroudedKeyBag: {
              const [algorithm, ciphertext] = yield* sequence(value, 2);
              const data = yield* Der.octets(ciphertext);
              const key = yield* decrypt(algorithm, data);
              keys.push({ ...info, value: key });
              break;
            }
            case Oid.certBag: {
              const cert = yield* contentInfo(value);
              if (cert.oid !== Oid.x509Certificate) return unsupported(cert.oid);
              const der = yield* Der.octets(cert.content);
              certificates.push({ ...info, value: new Uint8Array(der) });
              break;
            }
            case Oid.safeContentsBag:
              yield* bags(value, depth + 1);
              break;
          }
        }
        return Result.ok(undefined);
      });
    }

    const result = Result.gen(function* () {
      const { hash, salt, iterations, data, tag } = yield* envelope(bytes, rounds);
      const key = yield* (provider.deriveKey ?? deriveKey)(hash, password, { salt, iterations, purpose: "mac", length: hash.outputLen });
      const valid = verify(hash, key, data, tag);
      key.fill(0);
      if (!valid) return fail("Pkcs12.parse", "IntegrityFailed", "Incorrect password or damaged PKCS#12 file");

      // Do not parse or decrypt any bag until authenticating the original bytes.
      const list = yield* embedded(data);
      const entries = yield* sequence(list, 0, Infinity);
      for (const entry of entries) {
        const { oid, content } = yield* contentInfo(entry);
        if (oid === Oid.data) {
          const plain = yield* Der.octets(content);
          const root = yield* embedded(plain);
          yield* bags(root, 0);
        } else if (oid === Oid.encryptedData) {
          const [version, encrypted] = yield* sequence(content, 2);
          if ((yield* Der.integer(version)) !== 0n) return invalid("Unexpected EncryptedData version");
          const [type, algorithm, ciphertext] = yield* sequence(encrypted, 3);
          if ((yield* Der.oid(type)) !== Oid.data) return invalid("Expected encrypted data");
          const encoded = yield* encryptedBytes(ciphertext);
          const plain = yield* decrypt(algorithm, encoded);
          const decoded = embedded(plain).flatMap(root => bags(root, 0));
          plain.fill(0);
          if (!decoded.ok) return decoded;
        } else return unsupported(oid);
      }
      return Result.ok({ keys, certificates });
    });
    if (!result.ok) for (const bag of keys) bag.value.fill(0);
    return result.mapError(parseError);
  };
}

export { identityReader, selectIdentity, type Identity } from "./identity.ts";
