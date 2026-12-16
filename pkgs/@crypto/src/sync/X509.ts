/**
 * Inspect one X.509 certificate in DER or PEM. Parsing extracts metadata only.
 * It does not authenticate the issuer, verify signatures or establish trust.
 * Check the chain, validity and revocation with a trust store before relying on a certificate.
 *
 * @example
 * ```ts
 * import { X509 } from "@modus.ts/crypto/Sync";
 *
 * const cert = X509.parse(pem).getOrThrow();
 * cert.subject;                                        // "CN=Example,O=Example Inc,C=US"
 * const now = Date.now() / 1000;
 * cert.notBefore <= now && now <= cert.notAfter;       // inside the validity window
 * ```
 * @module
 */
import { equals } from "modus.ts/Bytes";
import { Result } from "modus.ts/Result";
import * as Base64 from "@modus.ts/encoding/Base64";
import * as Hex from "@modus.ts/encoding/Hex";
import { CryptoError } from "../CryptoError.ts";
import { algorithm, sequence } from "./internal/asn1.ts";
import { Oid } from "./internal/oid.ts";
import * as Rsa from "./Rsa.ts";
import * as Der from "./Der.ts";

const usages = [
  "digitalSignature", "nonRepudiation", "keyEncipherment", "dataEncipherment", "keyAgreement",
  "keyCertSign", "cRLSign", "encipherOnly", "decipherOnly",
] as const;

/** Bits of the X.509 KeyUsage extension (RFC 5280, section 4.2.1.3), by name. */
export type KeyUsage = typeof usages[number];

/** Metadata read from a certificate. Nothing here has been verified. */
export interface Certificate {
  /** Certificate version as written in documents (1, 2 or 3), not the encoded 0, 1 or 2. */
  readonly version: 1 | 2 | 3;
  /** Decimal, including serial numbers larger than a JavaScript safe integer. */
  readonly serialNumber: string;
  /** Distinguished names in RFC 2253 order. */
  readonly issuer: string;
  /** May be empty when the certificate identifies its subject in an extension. */
  readonly subject: string;
  /** Inclusive validity bounds in Unix seconds. */
  readonly notBefore: number;
  /** Last second the certificate is valid. */
  readonly notAfter: number;
  /** Algorithm identifiers as dotted OIDs. */
  readonly signatureAlgorithm: string;
  /** Subject key algorithm, e.g. `"1.2.840.113549.1.1.1"` for rsaEncryption. */
  readonly publicKeyAlgorithm: string;
  /** Complete SubjectPublicKeyInfo DER for KeyFormat.decode. */
  readonly spki: Uint8Array;
  /** Unsigned big-endian components for rsaEncryption keys. */
  readonly rsa?: Rsa.PublicKey;
  /** Absent when the certificate does not specify KeyUsage. */
  readonly keyUsage?: readonly KeyUsage[];
  /** Whether KeyUsage permits document signing, independent of validity and trust. */
  readonly canSign: boolean;
}

const invalid = (message: string, cause?: unknown) => new CryptoError({
  operation: "Sync.X509.parse", kind: "InvalidCertificate", message, cause,
});

const names: Record<string, string> = {
  "2.5.4.3": "CN", "2.5.4.6": "C", "2.5.4.7": "L", "2.5.4.8": "ST", "2.5.4.9": "STREET",
  "2.5.4.10": "O", "2.5.4.11": "OU", "0.9.2342.19200300.100.1.1": "UID", "0.9.2342.19200300.100.1.25": "DC",
};

function attribute(oid: string, value: Der.Element) {
  const name = names[oid];
  if (!name || ![12, 18, 19, 20, 22, 30].includes(value.tag))
    return Result.ok(oid + "=#" + Hex.encode(value.raw));
  return Result.try(() => {
    const text = value.tag === 20
      ? Array.from(value.content, byte => String.fromCharCode(byte)).join("")
      : new TextDecoder(value.tag === 30 ? "utf-16be" : "utf-8", { fatal: true, ignoreBOM: true }).decode(value.content);
    const escaped = text.replace(/^[ #]| $|[,+="\\<>;]|[\x00-\x1f\x7f]/g, char =>
      "\\" + (char < " " || char === "\x7f" ? Hex.encode(char) : char));
    return name + "=" + escaped;
  }, cause => invalid("Invalid distinguished name string", cause));
}

function distinguishedName(element: Der.Element, allowEmpty: boolean) {
  return Result.gen(function* () {
    const sets = yield* sequence(element, allowEmpty ? 0 : 1, Infinity);
    const rdns: string[] = [];
    for (const set of sets) {
      if (set.tag !== 0x31) return Result.error(invalid("Expected name attribute set"));
      const attributes = yield* Der.children(set);
      if (!attributes.length) return Result.error(invalid("Empty name attribute set"));
      const parts: string[] = [];
      for (const item of attributes) {
        const [type, value] = yield* sequence(item, 2);
        const oid = yield* Der.oid(type);
        parts.push(yield* attribute(oid, value));
      }
      rdns.push(parts.join("+"));
    }
    return Result.ok(rdns.reverse().join(","));
  });
}

function time(element: Der.Element) {
  const length = element.tag === 23 ? 13 : element.tag === 24 ? 15 : 0;
  const bytes = element.content;
  if (!length || bytes.length !== length || bytes[length - 1] !== 90 ||
    bytes.subarray(0, -1).some(byte => byte < 48 || byte > 57))
    return Result.error(invalid("Expected UTC certificate time with seconds"));
  const text = String.fromCharCode(...bytes);
  const year = length === 13 ? (Number(text.slice(0, 2)) < 50 ? "20" : "19") + text.slice(0, 2) : text.slice(0, 4);
  const rest = text.slice(-11);
  const iso = year + "-" + rest.slice(0, 2) + "-" + rest.slice(2, 4) + "T" +
    rest.slice(4, 6) + ":" + rest.slice(6, 8) + ":" + rest.slice(8, 10) + ".000Z";
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== iso)
    return Result.error(invalid("Invalid certificate date"));
  return Result.ok(date.getTime() / 1000);
}

function publicKey(spki: Der.Element) {
  return Result.gen(function* () {
    const [identifier, bits] = yield* sequence(spki, 2);
    const publicKeyAlgorithm = yield* algorithm(identifier);
    const key = yield* Der.bitString(bits);
    if (!key.bytes.length) return Result.error(invalid("Empty public key"));
    const fields = { publicKeyAlgorithm, spki: spki.raw };
    if (publicKeyAlgorithm !== Oid.rsaEncryption) return Result.ok(fields);
    const rsa = yield* Rsa.fromSpki(spki.raw).mapError(cause => invalid("Invalid RSA public key", cause));
    return Result.ok({ ...fields, rsa });
  });
}

function extensions(wrapper: Der.Element) {
  return Result.gen(function* () {
    const list = yield* Der.explicit(wrapper, 3);
    const entries = yield* sequence(list, 1, Infinity);
    const seen = new Set<string>();
    let keyUsage: KeyUsage[] | undefined;
    for (const entry of entries) {
      const fields = yield* sequence(entry, 2, 3);
      const oid = yield* Der.oid(fields[0]);
      if (seen.has(oid)) return Result.error(invalid("Duplicate certificate extension"));
      seen.add(oid);
      if (fields.length === 3 && (fields[1].tag !== 1 || fields[1].content[0] !== 255))
        return Result.error(invalid("Invalid critical extension flag"));
      const value = yield* Der.octets(fields[fields.length - 1]);
      if (oid !== Oid.keyUsage) continue;
      const { bytes, unusedBits } = yield* Der.parse(value).flatMap(Der.bitString);
      const count = bytes.length * 8 - unusedBits;
      if (!count || count > usages.length || !(bytes[bytes.length - 1] & (1 << unusedBits)))
        return Result.error(invalid("Invalid KeyUsage bits"));
      keyUsage = usages.filter((_, i) => (bytes[i >> 3] & (128 >> (i % 8))) !== 0);
    }
    return Result.ok(keyUsage);
  });
}

function decode(bytes: Uint8Array) {
  return Result.gen(function* () {
    const root = yield* Der.parse(bytes);
    const [tbs, signatureId, signature] = yield* sequence(root, 3);
    const signatureAlgorithm = yield* algorithm(signatureId);
    const bits = yield* Der.bitString(signature);
    if (!bits.bytes.length || bits.unusedBits) return Result.error(invalid("Invalid certificate signature"));
    const fields = yield* sequence(tbs, 6, 10);
    const start = fields[0].tag === 0xa0 ? 1 : 0;
    let version: Certificate["version"] = 1;
    if (start) {
      const v = yield* Der.explicit(fields[0], 0).flatMap(Der.integer);
      if (v !== 1n && v !== 2n) return Result.error(invalid("Invalid certificate version"));
      version = v === 1n ? 2 : 3;
    }
    if (fields.length < start + 6) return Result.error(invalid("Incomplete TBSCertificate"));
    const [serial, innerId, issuerName, validity, subjectName, spki, ...optional] = fields.slice(start);
    if (!equals(innerId.raw, signatureId.raw)) return Result.error(invalid("Signature algorithms disagree"));
    const number = yield* Der.integer(serial);
    if (number < 0n) return Result.error(invalid("Negative certificate serial number"));
    const issuer = yield* distinguishedName(issuerName, false);
    const subject = yield* distinguishedName(subjectName, true);
    const [from, to] = yield* sequence(validity, 2);
    const notBefore = yield* time(from);
    const notAfter = yield* time(to);
    if (notAfter < notBefore) return Result.error(invalid("Reversed certificate validity"));
    const key = yield* publicKey(spki);
    let i = 0;
    // Issuer and subject unique IDs are IMPLICIT BIT STRINGs, in that order.
    if (version >= 2) {
      for (const tag of [0x81, 0x82]) {
        if (optional[i]?.tag !== tag) continue;
        const bits = optional[i++].content;
        const unused = bits[0];
        if (!bits.length || unused > 7 || (bits.length === 1 && unused !== 0) ||
          (bits[bits.length - 1] & ((1 << unused) - 1)) !== 0)
          return Result.error(invalid("Invalid unique identifier"));
      }
    }
    const keyUsage = version === 3 && optional[i]?.tag === 0xa3 ? yield* extensions(optional[i++]) : undefined;
    if (i !== optional.length) return Result.error(invalid("Unexpected TBSCertificate field"));
    const canSign = !keyUsage || keyUsage.includes("digitalSignature") || keyUsage.includes("nonRepudiation");
    return Result.ok({
      version, serialNumber: number.toString(), issuer, subject, notBefore, notAfter,
      signatureAlgorithm, ...key, keyUsage, canSign,
    });
  });
}

/**
 * Read one DER certificate or PEM CERTIFICATE block. DER byte views borrow the input buffer.
 *
 * @param input - DER bytes, or text holding exactly one `BEGIN CERTIFICATE` block.
 * @returns The certificate metadata, or a CryptoError with kind `InvalidCertificate` when the
 *   PEM, DER or certificate structure is invalid.
 * @example
 * ```ts
 * const cert = X509.parse(der).getOrThrow();
 * cert.canSign && cert.rsa !== undefined; // RSA key allowed to sign documents
 * ```
 */
export function parse(input: Uint8Array | string): Result<Certificate, CryptoError> {
  if (typeof input === "string") {
    const pem = /^-----BEGIN CERTIFICATE-----\r?\n([A-Za-z0-9+/=\r\n]+)\r?\n-----END CERTIFICATE-----$/.exec(input.trim());
    if (!pem) return Result.error(invalid("Invalid certificate PEM envelope"));
    const decoded = Base64.decode(pem[1].replace(/[\r\n]/g, ""));
    if (!decoded.ok) return Result.error(invalid("Invalid certificate base64", decoded.error));
    input = decoded.value;
  }
  return decode(input).mapError(error => error instanceof CryptoError ? error : invalid(error.message, error));
}
