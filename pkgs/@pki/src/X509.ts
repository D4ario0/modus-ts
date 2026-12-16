/**
 * Read X.509 certificates in DER or PEM and verify their signatures.
 *
 * {@link parse} extracts metadata and every standard extension. It does not verify anything.
 * {@link verify} checks one signature against an issuer's key. Neither establishes trust: that
 * needs a chain to a trust anchor, validity checks and revocation.
 *
 * @example
 * ```ts
 * import { X509 } from "@modus.ts/pki";
 *
 * const cert = X509.parse(pem).getOrThrow();
 * cert.subject;                                         // "CN=example.com,O=Example Inc,C=US"
 * cert.subjectAltName;                                  // [{ type: "dns", value: "example.com" }]
 * const issuer = X509.parse(issuerPem).getOrThrow();
 * (await X509.verify(cert, issuer)).getOrThrow();       // true when the issuer signed it
 * ```
 * @module
 */
import { equals } from "modus.ts/Bytes";
import { Result } from "modus.ts/Result";
import * as Hex from "modus.ts/Hex";
import { CryptoError } from "@modus.ts/crypto/CryptoError";
import { fail, input, native, provide } from "@modus.ts/crypto/internal";
import { malformed, sequence } from "./internal/asn1.ts";
import { Oid } from "./internal/oid.ts";
import { Signature } from "./internal/primitives.ts";
import { pssParameters, type Hash } from "./internal/pss.ts";
import * as Der from "./Der.ts";
import * as Key from "./Key.ts";
import * as Pem from "./Pem.ts";

const usages = [
  "digitalSignature", "nonRepudiation", "keyEncipherment", "dataEncipherment", "keyAgreement",
  "keyCertSign", "cRLSign", "encipherOnly", "decipherOnly",
] as const;

/** Bits of the X.509 KeyUsage extension (RFC 5280, section 4.2.1.3), by name. */
export type KeyUsage = typeof usages[number];

const reasons = [
  "unused", "keyCompromise", "cACompromise", "affiliationChanged", "superseded",
  "cessationOfOperation", "certificateHold", "privilegeWithdrawn", "aACompromise",
] as const;

/** Revocation reasons a CRL distribution point covers. */
export type RevocationReason = typeof reasons[number];

/** Common ExtendedKeyUsage purposes, as OIDs to compare with {@link Certificate.extendedKeyUsage}. */
export const Purpose = Object.freeze({
  serverAuth: "1.3.6.1.5.5.7.3.1",
  clientAuth: "1.3.6.1.5.5.7.3.2",
  codeSigning: "1.3.6.1.5.5.7.3.3",
  emailProtection: "1.3.6.1.5.5.7.3.4",
  timeStamping: "1.3.6.1.5.5.7.3.8",
  ocspSigning: "1.3.6.1.5.5.7.3.9",
  any: "2.5.29.37.0",
} as const);

/**
 * A name from SubjectAltName, IssuerAltName, NameConstraints or another extension.
 * IP addresses are text: `"192.0.2.1"` or `"2001:db8::1"`, and in name constraints a range
 * such as `"10.0.0.0/8"`.
 */
export type GeneralName =
  | { readonly type: "dns"; readonly value: string }
  | { readonly type: "email"; readonly value: string }
  | { readonly type: "uri"; readonly value: string }
  | { readonly type: "ip"; readonly value: string }
  /** A distinguished name in RFC 2253 form, with its DER for exact comparison. */
  | { readonly type: "directory"; readonly value: string; readonly der: Uint8Array }
  | { readonly type: "registeredId"; readonly value: string }
  /** An otherName such as a Microsoft UPN. `value` is the DER of the inner value. */
  | { readonly type: "other"; readonly oid: string; readonly value: Uint8Array }
  /** x400Address and ediPartyName, which are kept as DER. */
  | { readonly type: "unsupported"; readonly der: Uint8Array };

/** An extension as written in the certificate. `value` is the DER inside the OCTET STRING. */
export interface Extension {
  readonly oid: string;
  readonly critical: boolean;
  readonly value: Uint8Array;
}

/** BasicConstraints (RFC 5280, section 4.2.1.9). */
export interface BasicConstraints {
  /** Whether the subject is a CA. */
  readonly ca: boolean;
  /** How many intermediate CAs may follow this one. Absent means no limit. */
  readonly pathLength?: number;
}

/** AuthorityKeyIdentifier (RFC 5280, section 4.2.1.1). */
export interface AuthorityKeyId {
  /** Matches the issuer's {@link Certificate.subjectKeyId}. */
  readonly keyId?: Uint8Array;
  readonly issuer?: readonly GeneralName[];
  /** Decimal serial number of the issuer's certificate. */
  readonly serialNumber?: string;
}

/** One CRLDistributionPoints entry (RFC 5280, section 4.2.1.13). */
export interface DistributionPoint {
  /** Where to fetch the CRL, usually one HTTP URI. */
  readonly fullName?: readonly GeneralName[];
  /** Absent when the CRL covers every reason. */
  readonly reasons?: readonly RevocationReason[];
  readonly crlIssuer?: readonly GeneralName[];
}

/** AuthorityInfoAccess URIs (RFC 5280, section 4.2.2.1). */
export interface AuthorityInfoAccess {
  /** OCSP responders. */
  readonly ocsp: readonly string[];
  /** Where to download the issuer's certificate. */
  readonly caIssuers: readonly string[];
}

/** One CertificatePolicies entry with its certification practice statement URIs. */
export interface Policy {
  readonly oid: string;
  readonly cps: readonly string[];
}

/** NameConstraints (RFC 5280, section 4.2.1.10). */
export interface NameConstraints {
  readonly permitted: readonly GeneralName[];
  readonly excluded: readonly GeneralName[];
}

/** One QCStatements entry (ETSI EN 319 412-5). `info` is the DER of statementInfo. */
export interface QcStatement {
  readonly oid: string;
  readonly info?: Uint8Array;
}

/**
 * Metadata read from a certificate. Nothing here has been verified.
 * Byte arrays are views into the parsed input. Copy them to keep them independently.
 */
export interface Certificate {
  /** Certificate version as written in documents (1, 2 or 3), not the encoded 0, 1 or 2. */
  readonly version: 1 | 2 | 3;
  /** Decimal, including serial numbers larger than a JavaScript safe integer. */
  readonly serialNumber: string;
  /** Distinguished names in RFC 2253 order. */
  readonly issuer: string;
  /** May be empty when the certificate identifies its subject in SubjectAltName. */
  readonly subject: string;
  /** DER of the issuer name, for exact comparison with an issuer's `subjectDer`. */
  readonly issuerDer: Uint8Array;
  /** DER of the subject name. */
  readonly subjectDer: Uint8Array;
  /** Inclusive validity bounds in Unix seconds. */
  readonly notBefore: number;
  /** Last second the certificate is valid. */
  readonly notAfter: number;
  /** Signature algorithm as a dotted OID, e.g. `"1.2.840.113549.1.1.11"` for sha256WithRSAEncryption. */
  readonly signatureAlgorithm: string;
  /** DER of the signature algorithm parameters, when present. */
  readonly signatureParameters?: Uint8Array;
  /** The signature bytes. ECDSA signatures are DER. */
  readonly signature: Uint8Array;
  /** DER of the signed TBSCertificate. */
  readonly tbs: Uint8Array;
  /** Subject key algorithm, e.g. `"1.2.840.113549.1.1.1"` for rsaEncryption. */
  readonly publicKeyAlgorithm: string;
  /** Complete SubjectPublicKeyInfo DER. */
  readonly spki: Uint8Array;
  /** The subject key, absent for algorithms {@link Key} does not support (such as DSA or Ed448). */
  readonly publicKey?: Key.PublicKey;
  /** Every extension in certificate order, understood or not. */
  readonly extensions: readonly Extension[];
  /**
   * Critical extensions this module does not understand. RFC 5280 requires rejecting such a
   * certificate. Parsing keeps it so it can be inspected; signer selection skips it.
   */
  readonly unhandledCritical: readonly string[];
  /** Absent when the certificate does not specify KeyUsage. */
  readonly keyUsage?: readonly KeyUsage[];
  /** Purpose OIDs. See {@link Purpose}. Absent when unrestricted. */
  readonly extendedKeyUsage?: readonly string[];
  readonly basicConstraints?: BasicConstraints;
  readonly subjectAltName?: readonly GeneralName[];
  readonly issuerAltName?: readonly GeneralName[];
  /** SubjectKeyIdentifier. */
  readonly subjectKeyId?: Uint8Array;
  readonly authorityKeyId?: AuthorityKeyId;
  readonly crlDistributionPoints?: readonly DistributionPoint[];
  readonly authorityInfoAccess?: AuthorityInfoAccess;
  /** CertificatePolicies. */
  readonly policies?: readonly Policy[];
  readonly nameConstraints?: NameConstraints;
  readonly qcStatements?: readonly QcStatement[];
  /** Whether KeyUsage permits document signing, independent of validity and trust. */
  readonly canSign: boolean;
}

type Failure = Der.MalformedDer | CryptoError;
type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type Extensions = Mutable<Pick<Certificate, "keyUsage" | "extendedKeyUsage" | "basicConstraints" | "subjectAltName" |
  "issuerAltName" | "subjectKeyId" | "authorityKeyId" | "crlDistributionPoints" | "authorityInfoAccess" | "policies" |
  "nameConstraints" | "qcStatements">>;

const invalid = (message: string, cause?: unknown) => new CryptoError({
  operation: "X509.parse", kind: "InvalidCertificate", message, cause,
});

const names: Record<string, string> = {
  "2.5.4.3": "CN", "2.5.4.6": "C", "2.5.4.7": "L", "2.5.4.8": "ST", "2.5.4.9": "STREET",
  "2.5.4.10": "O", "2.5.4.11": "OU", "0.9.2342.19200300.100.1.1": "UID", "0.9.2342.19200300.100.1.25": "DC",
};

function attribute(oid: string, value: Der.Element) {
  const name = Object.hasOwn(names, oid) ? names[oid] : undefined;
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

/** Read an IMPLICIT primitive value by restoring its universal tag. */
const retag = (element: Der.Element, tag: number) => {
  const bytes = new Uint8Array(element.raw);
  bytes[0] = tag;
  return Der.parse(bytes);
};

function ascii(element: Der.Element): Result<string, Failure> {
  return element.content.every(byte => byte < 0x80)
    ? Result.ok(String.fromCharCode(...element.content))
    : malformed(element, "Expected an ASCII name");
}

function ipv6(bytes: Uint8Array) {
  const groups = Array.from({ length: 8 }, (_, i) => (bytes[2 * i] << 8) | bytes[2 * i + 1]);
  // RFC 5952: compress the first longest run of two or more zero groups.
  let best = -1, bestLength = 1;
  for (let i = 0; i < 8;) {
    let j = i;
    while (j < 8 && groups[j] === 0) j++;
    if (j - i > bestLength) [best, bestLength] = [i, j - i];
    i = j === i ? i + 1 : j;
  }
  const hex = groups.map(group => group.toString(16));
  if (best < 0) return hex.join(":");
  return hex.slice(0, best).join(":") + "::" + hex.slice(best + bestLength).join(":");
}

function address(element: Der.Element, range: boolean): Result<string, Failure> {
  const bytes = element.content;
  const size = range ? bytes.length / 2 : bytes.length;
  if (size !== 4 && size !== 16) return malformed(element, "Invalid IP address length");
  const ip = bytes.subarray(0, size);
  const text = size === 4 ? ip.join(".") : ipv6(ip);
  if (!range) return Result.ok(text);
  const mask = bytes.subarray(size);
  let prefix = 0;
  while (prefix < size * 8 && mask[prefix >> 3] & (128 >> (prefix & 7))) prefix++;
  for (let bit = prefix; bit < size * 8; bit++)
    if (mask[bit >> 3] & (128 >> (bit & 7))) return malformed(element, "Non-contiguous IP address mask");
  return Result.ok(text + "/" + prefix);
}

function generalName(element: Der.Element, range = false): Result<GeneralName, Failure> {
  return Result.gen(function* () {
    switch (element.tag) {
      case 0xa0: {
        const [type, value] = yield* Der.children(element);
        if (!type || !value) return malformed(element, "Invalid otherName");
        return Result.ok({ type: "other", oid: yield* Der.oid(type), value: (yield* Der.explicit(value, 0)).raw } as const);
      }
      case 0x81: return Result.ok({ type: "email", value: yield* ascii(element) } as const);
      case 0x82: return Result.ok({ type: "dns", value: yield* ascii(element) } as const);
      case 0x86: return Result.ok({ type: "uri", value: yield* ascii(element) } as const);
      case 0x87: return Result.ok({ type: "ip", value: yield* address(element, range) } as const);
      case 0xa4: {
        const name = yield* Der.explicit(element, 4);
        return Result.ok({ type: "directory", value: yield* distinguishedName(name, true), der: name.raw } as const);
      }
      case 0x88: return Result.ok({ type: "registeredId", value: yield* retag(element, 6).flatMap(Der.oid) } as const);
      case 0xa3:
      case 0xa5: return Result.ok({ type: "unsupported", der: element.raw } as const);
      default: return malformed(element, "Unknown GeneralName");
    }
  });
}

function generalNames(element: Der.Element) {
  return Result.gen(function* () {
    const list: GeneralName[] = [];
    for (const item of yield* Der.children(element)) list.push(yield* generalName(item));
    return Result.ok(list);
  });
}

function namedBits<T extends string>(bits: { bytes: Uint8Array; unusedBits: number }, labels: readonly T[]) {
  const { bytes, unusedBits } = bits;
  const count = bytes.length * 8 - unusedBits;
  if (!count || count > labels.length || unusedBits > 7 || !(bytes[bytes.length - 1] & (1 << unusedBits)))
    return undefined;
  return labels.filter((_, i) => (bytes[i >> 3] & (128 >> (i % 8))) !== 0);
}

const list = (element: Der.Element) => sequence(element, 1, Infinity);

function boolean(element: Der.Element): Result<boolean, Failure> {
  if (element.tag !== 1 || element.content.length !== 1 || (element.content[0] !== 0 && element.content[0] !== 0xff))
    return malformed(element, "Expected BOOLEAN");
  return Result.ok(element.content[0] === 0xff);
}

/** Read one understood extension into `into`. Returns false for an OID this module does not handle. */
function extension(oid: string, root: Der.Element, into: Extensions): Result<boolean, Failure> {
  return Result.gen(function* () {
    switch (oid) {
      case Oid.keyUsage: {
        const usage = namedBits(yield* Der.bitString(root), usages);
        if (!usage) return malformed(root, "Invalid KeyUsage bits");
        into.keyUsage = usage;
        break;
      }
      case Oid.extKeyUsage: {
        const purposes: string[] = [];
        for (const item of yield* list(root)) purposes.push(yield* Der.oid(item));
        into.extendedKeyUsage = purposes;
        break;
      }
      case Oid.basicConstraints: {
        const fields = yield* sequence(root, 0, 2);
        let i = 0, ca = false;
        if (fields[i]?.tag === 1) ca = yield* boolean(fields[i++]);
        let pathLength: number | undefined;
        if (fields[i]) {
          const value = yield* Der.integer(fields[i++]);
          if (value < 0n || value > 0x7fffffffn) return malformed(root, "Invalid path length");
          pathLength = Number(value);
        }
        if (i !== fields.length) return malformed(root, "Invalid BasicConstraints");
        into.basicConstraints = pathLength === undefined ? { ca } : { ca, pathLength };
        break;
      }
      case Oid.subjectAltName:
      case Oid.issuerAltName: {
        yield* list(root);
        const names = yield* generalNames(root);
        if (oid === Oid.subjectAltName) into.subjectAltName = names;
        else into.issuerAltName = names;
        break;
      }
      case Oid.subjectKeyIdentifier:
        into.subjectKeyId = yield* Der.octets(root);
        break;
      case Oid.authorityKeyIdentifier: {
        const id: Mutable<AuthorityKeyId> = {};
        let last = -1;
        for (const field of yield* sequence(root, 0, 3)) {
          const tag = field.tag & 0x1f;
          if (tag <= last || ![0x80, 0xa1, 0x82].includes(field.tag)) return malformed(field, "Invalid AuthorityKeyIdentifier");
          last = tag;
          if (tag === 0) id.keyId = field.content;
          else if (tag === 1) id.issuer = yield* generalNames(field);
          else id.serialNumber = BigInt("0x" + (Hex.encode(yield* retag(field, 2).flatMap(Der.unsigned)) || "0")).toString();
        }
        into.authorityKeyId = id;
        break;
      }
      case Oid.crlDistributionPoints: {
        const points: DistributionPoint[] = [];
        for (const item of yield* list(root)) {
          const point: Mutable<DistributionPoint> = {};
          let last = -1;
          for (const field of yield* sequence(item, 0, 3)) {
            const tag = field.tag & 0x1f;
            if (tag <= last || ![0xa0, 0x81, 0xa2].includes(field.tag)) return malformed(field, "Invalid DistributionPoint");
            last = tag;
            if (tag === 0) {
              const name = yield* Der.explicit(field, 0);
              if (name.tag === 0xa0) point.fullName = yield* generalNames(name);
              else if (name.tag !== 0xa1) return malformed(name, "Invalid DistributionPointName");
            } else if (tag === 1) {
              const bits = yield* retag(field, 3).flatMap(Der.bitString);
              const covered = namedBits(bits, reasons);
              if (!covered) return malformed(field, "Invalid revocation reasons");
              point.reasons = covered;
            } else {
              point.crlIssuer = yield* generalNames(field);
            }
          }
          points.push(point);
        }
        into.crlDistributionPoints = points;
        break;
      }
      case Oid.authorityInfoAccess: {
        const access = { ocsp: [] as string[], caIssuers: [] as string[] };
        for (const item of yield* list(root)) {
          const [method, location] = yield* sequence(item, 2);
          const kind = yield* Der.oid(method);
          const name = yield* generalName(location);
          if (name.type !== "uri") continue;
          if (kind === Oid.ocsp) access.ocsp.push(name.value);
          else if (kind === Oid.caIssuers) access.caIssuers.push(name.value);
        }
        into.authorityInfoAccess = access;
        break;
      }
      case Oid.certificatePolicies: {
        const policies: Policy[] = [];
        for (const item of yield* list(root)) {
          const [id, qualifiers] = yield* sequence(item, 1, 2);
          const cps: string[] = [];
          for (const qualifier of qualifiers ? yield* list(qualifiers) : []) {
            const [kind, value] = yield* sequence(qualifier, 1, 2);
            if ((yield* Der.oid(kind)) === Oid.cps && value?.tag === 22) cps.push(yield* ascii(value));
          }
          policies.push({ oid: yield* Der.oid(id), cps });
        }
        into.policies = policies;
        break;
      }
      case Oid.nameConstraints: {
        const constraints = { permitted: [] as GeneralName[], excluded: [] as GeneralName[] };
        let last = -1;
        for (const field of yield* sequence(root, 0, 2)) {
          if ((field.tag !== 0xa0 && field.tag !== 0xa1) || (field.tag & 1) <= last)
            return malformed(field, "Invalid NameConstraints");
          last = field.tag & 1;
          const target = last ? constraints.excluded : constraints.permitted;
          for (const subtree of yield* Der.children(field)) {
            const [base, ...bounds] = yield* sequence(subtree, 1, 3);
            // RFC 5280 requires minimum 0 and no maximum. Accept an explicit, non-DER zero minimum.
            if (bounds.length > 1 || (bounds[0] && (bounds[0].tag !== 0x80 || bounds[0].content.some(byte => byte !== 0))))
              return malformed(subtree, "Name constraints must not set a minimum or maximum");
            target.push(yield* generalName(base, true));
          }
        }
        into.nameConstraints = constraints;
        break;
      }
      case Oid.qcStatements: {
        const statements: QcStatement[] = [];
        for (const item of yield* list(root)) {
          const [id, info] = yield* sequence(item, 1, 2);
          statements.push(info ? { oid: yield* Der.oid(id), info: info.raw } : { oid: yield* Der.oid(id) });
        }
        into.qcStatements = statements;
        break;
      }
      default:
        return Result.ok(false);
    }
    return Result.ok(true);
  });
}

function extensions(wrapper: Der.Element) {
  return Result.gen(function* () {
    const entries = yield* Der.explicit(wrapper, 3).flatMap(list);
    const all: Extension[] = [];
    const unhandledCritical: string[] = [];
    const parsed: Extensions = {};
    for (const entry of entries) {
      const fields = yield* sequence(entry, 2, 3);
      const oid = yield* Der.oid(fields[0]);
      if (all.some(extension => extension.oid === oid)) return Result.error(invalid("Duplicate certificate extension"));
      // DER omits the DEFAULT FALSE, so a present flag must be TRUE.
      if (fields.length === 3 && (fields[1].tag !== 1 || fields[1].content.length !== 1 || fields[1].content[0] !== 255))
        return Result.error(invalid("Invalid critical extension flag"));
      const critical = fields.length === 3;
      const value = yield* Der.octets(fields[fields.length - 1]);
      all.push({ oid, critical, value });
      const handled = yield* Der.parse(value).flatMap(root => extension(oid, root, parsed))
        .mapError(cause => invalid("Invalid extension " + oid, cause));
      if (critical && !handled) unhandledCritical.push(oid);
    }
    return Result.ok({ extensions: all, unhandledCritical, ...parsed });
  });
}

function decode(bytes: Uint8Array) {
  return Result.gen(function* () {
    const root = yield* Der.parse(bytes);
    const [tbs, signatureId, signatureBits] = yield* sequence(root, 3);
    const [algorithmId, params] = yield* sequence(signatureId, 1, 2);
    const signatureAlgorithm = yield* Der.oid(algorithmId);
    const bits = yield* Der.bitString(signatureBits);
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
    const [keyId] = yield* sequence(spki, 2);
    const publicKeyAlgorithm = yield* sequence(keyId, 1, 2).flatMap(([oid]) => Der.oid(oid));
    const key = Key.readPublic(spki.raw);
    if (!key.ok && key.error.reason._tag !== "UnsupportedAlgorithm")
      return Result.error(invalid("Invalid public key", key.error));
    let i = 0;
    // Issuer and subject unique IDs are IMPLICIT BIT STRINGs, in that order.
    if (version >= 2) {
      for (const tag of [0x81, 0x82]) {
        if (optional[i]?.tag !== tag) continue;
        const unique = optional[i++].content;
        const unused = unique[0];
        if (!unique.length || unused > 7 || (unique.length === 1 && unused !== 0) ||
          (unique[unique.length - 1] & ((1 << unused) - 1)) !== 0)
          return Result.error(invalid("Invalid unique identifier"));
      }
    }
    const extended = version === 3 && optional[i]?.tag === 0xa3
      ? yield* extensions(optional[i++])
      : { extensions: [], unhandledCritical: [] };
    if (i !== optional.length) return Result.error(invalid("Unexpected TBSCertificate field"));
    const { keyUsage } = extended as Extensions;
    const canSign = !keyUsage || keyUsage.includes("digitalSignature") || keyUsage.includes("nonRepudiation");
    const certificate: Certificate = {
      version, serialNumber: number.toString(), issuer, subject,
      issuerDer: issuerName.raw, subjectDer: subjectName.raw, notBefore, notAfter,
      signatureAlgorithm, ...(params ? { signatureParameters: params.raw } : {}),
      signature: bits.bytes, tbs: tbs.raw, publicKeyAlgorithm, spki: spki.raw,
      ...(key.ok ? { publicKey: key.value } : {}), ...extended, canSign,
    };
    return Result.ok(certificate);
  });
}

/**
 * Read one DER certificate or PEM CERTIFICATE block. Extensions this module understands are
 * parsed into fields. Unknown extensions are kept in `extensions`, and unknown critical ones are
 * listed in `unhandledCritical`.
 *
 * @param input - DER bytes, or PEM text holding exactly one `CERTIFICATE` block. Text around the
 *   block is ignored.
 * @returns The certificate metadata, or a CryptoError with kind `InvalidCertificate` when the
 *   PEM, DER, certificate structure, public key or a known extension is invalid.
 * @example
 * ```ts
 * const cert = X509.parse(der).getOrThrow();
 * cert.basicConstraints?.ca;                                  // true for a CA
 * cert.extendedKeyUsage?.includes(X509.Purpose.serverAuth);   // TLS server certificate
 * ```
 */
export function parse(input: Uint8Array | string): Result<Certificate, CryptoError> {
  if (typeof input === "string") {
    const decoded = Pem.decode(input, "CERTIFICATE");
    if (!decoded.ok) return Result.error(invalid(decoded.error.message, decoded.error));
    input = decoded.value;
  }
  return decode(input).mapError(error => error instanceof CryptoError ? error : invalid(error.message, error));
}

/** Options for {@link verify}. */
export interface VerifyOptions {
  /** Accept SHA-1 RSA signatures, which are forgeable. Only for checking old archives. */
  readonly allowSha1?: boolean;
  /** Web Crypto provider for RSA. Defaults to `globalThis.crypto`. */
  readonly provider?: Crypto;
}

type Scheme =
  | { readonly kind: "pkcs1"; readonly hash: Hash }
  | { readonly kind: "pss"; readonly hash: Hash; readonly mgfHash: Hash; readonly saltLength: number }
  | { readonly kind: "ecdsa"; readonly hash: Hash }
  | { readonly kind: "ed25519" };

const rsaHashes: Record<string, Hash> = {
  [Oid.sha1WithRsa]: "SHA-1", [Oid.sha256WithRsa]: "SHA-256", [Oid.sha384WithRsa]: "SHA-384", [Oid.sha512WithRsa]: "SHA-512",
};
const ecdsaHashes: Record<string, Hash> = {
  [Oid.ecdsaSha1]: "SHA-1", [Oid.ecdsaSha256]: "SHA-256", [Oid.ecdsaSha384]: "SHA-384", [Oid.ecdsaSha512]: "SHA-512",
};
const signers = { "P-256": "ECDSA-P256", "P-384": "ECDSA-P384", "P-521": "ECDSA-P521" } as const;

function scheme(operation: string, certificate: Certificate): Result<Scheme, CryptoError> {
  const { signatureAlgorithm: oid, signatureParameters: params } = certificate;
  const unexpected = () => fail(operation, "InvalidCertificate", "Unexpected signature algorithm parameters");
  if (Object.hasOwn(rsaHashes, oid)) {
    const absent = !params || (params.length === 2 && params[0] === 5 && params[1] === 0);
    return absent ? Result.ok({ kind: "pkcs1", hash: rsaHashes[oid] }) : unexpected();
  }
  if (Object.hasOwn(ecdsaHashes, oid)) return params ? unexpected() : Result.ok({ kind: "ecdsa", hash: ecdsaHashes[oid] });
  if (oid === Oid.ed25519) return params ? unexpected() : Result.ok({ kind: "ed25519" });
  if (oid !== Oid.rsaPss) return fail(operation, "UnsupportedAlgorithm", "Unsupported signature algorithm " + oid);
  if (!params) return fail(operation, "InvalidCertificate", "RSA-PSS signatures need parameters");
  return Der.parse(params).flatMap(element => pssParameters(element, operation))
    .map((pss): Scheme => ({ kind: "pss", ...pss }))
    .mapError(error => error instanceof CryptoError ? error
      : new CryptoError({ operation, kind: "InvalidCertificate", cause: error, message: `${operation}: ${error.message}` }));
}

/**
 * Check that `issuer`'s key signed `certificate`. Supports RSA PKCS#1 v1.5 and RSA-PSS (through
 * Web Crypto) and ECDSA and Ed25519 (in pure TypeScript). Only the signature is checked: the
 * issuer's name, KeyUsage, validity and trust are the caller's to check, or a chain validator's.
 *
 * @param certificate - The certificate to check.
 * @param issuer - The issuing certificate, or its public key.
 * @returns Ok(true) for a valid signature and Ok(false) for a mismatch. Fails with
 *   `UnsupportedAlgorithm` for other algorithms and for SHA-1 unless allowed, and `InvalidKey`
 *   when the issuer key cannot make this kind of signature.
 * @example
 * ```ts
 * const valid = (await X509.verify(leaf, intermediate)).getOrThrow();
 * ```
 */
export function verify(certificate: Certificate, issuer: Certificate | Key.PublicKey, options: VerifyOptions = {}) {
  const operation = "X509.verify";
  return Result.gen(async function* () {
    const key = "type" in issuer ? issuer : issuer.publicKey;
    if (!key) return fail(operation, "UnsupportedAlgorithm", "Unsupported issuer key algorithm");
    const plan = yield* scheme(operation, certificate);
    if (plan.kind !== "ed25519" && plan.hash === "SHA-1" && (plan.kind === "ecdsa" || !options.allowSha1))
      return fail(operation, "UnsupportedAlgorithm", "SHA-1 signatures are not accepted");
    const wrongKey = () => fail(operation, "InvalidKey", "Issuer key cannot make this signature");
    const { tbs, signature } = certificate;
    if (plan.kind === "ed25519") {
      if (key.type !== "Ed25519") return wrongKey();
      return Signature.verify("Ed25519", key.key, tbs, signature);
    }
    if (plan.kind === "ecdsa") {
      if (key.type !== "EC") return wrongKey();
      return Signature.verify(signers[key.curve], key.point, tbs, signature,
        { hash: plan.hash as Exclude<Hash, "SHA-1">, format: "der" });
    }
    if (key.type !== "RSA" && key.type !== "RSA-PSS") return wrongKey();
    if (plan.kind === "pkcs1" && key.type === "RSA-PSS") return wrongKey();
    if (plan.kind === "pss") {
      if (plan.mgfHash !== plan.hash) return fail(operation, "UnsupportedAlgorithm", "RSA-PSS with a different MGF1 hash");
      const limits = key.type === "RSA-PSS" ? key.parameters : undefined;
      if (limits && (limits.hash !== plan.hash || limits.mgfHash !== plan.mgfHash || plan.saltLength < limits.saltLength))
        return wrongKey();
    }
    // Web Crypto only imports rsaEncryption keys, so present RSA-PSS keys as plain RSA.
    const spki = yield* Key.toSpki({ type: "RSA", modulus: key.modulus, exponent: key.exponent });
    const web = yield* provide(operation, options.provider);
    const name = plan.kind === "pss" ? "RSA-PSS" : "RSASSA-PKCS1-v1_5";
    const imported = yield* native(operation, () =>
      web.subtle.importKey("spki", spki, { name, hash: plan.hash }, false, ["verify"]));
    const params = plan.kind === "pss" ? { name, saltLength: plan.saltLength } : { name };
    return native(operation, () => web.subtle.verify(params, imported, input(signature), input(tbs)));
  });
}
