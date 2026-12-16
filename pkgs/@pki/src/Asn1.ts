/**
 * Describe ASN.1 values to encode with `Der.encode`. Values are plain readonly data, so building
 * one never fails: `Der.encode` checks the whole tree at once and reports the first problem with
 * its path. Use {@link raw} to embed an element you parsed or encoded earlier.
 *
 * @example
 * ```ts
 * import { Asn1, Der } from "@modus.ts/pki";
 *
 * // AlgorithmIdentifier for sha256WithRSAEncryption.
 * const algorithm = Asn1.sequence(Asn1.oid("1.2.840.113549.1.1.11"), Asn1.null());
 * Der.encode(algorithm); // Ok(30 0d 06 09 2a 86 48 86 f7 0d 01 01 0b 05 00)
 * ```
 * @module
 */

/** Character sets of the ASN.1 string types used in certificates. */
export type StringKind = "utf8" | "printable" | "ia5" | "numeric" | "bmp";

/** One ASN.1 value. Build values with the functions in this module, not by hand. */
export type Value =
  | { readonly type: "boolean"; readonly value: boolean }
  | { readonly type: "integer"; readonly value: bigint | number | Uint8Array }
  | { readonly type: "enumerated"; readonly value: bigint | number }
  | { readonly type: "bitString"; readonly bytes: Uint8Array; readonly unusedBits: number }
  | { readonly type: "octetString"; readonly bytes: Uint8Array }
  | { readonly type: "null" }
  | { readonly type: "oid"; readonly value: string }
  | { readonly type: "string"; readonly kind: StringKind; readonly value: string }
  | { readonly type: "time"; readonly kind: "utc" | "generalized"; readonly value: Date | number }
  | { readonly type: "sequence"; readonly items: readonly Value[] }
  | { readonly type: "set"; readonly items: readonly Value[] }
  | { readonly type: "explicit"; readonly tag: number; readonly value: Value }
  | { readonly type: "implicit"; readonly tag: number; readonly value: Value }
  | { readonly type: "raw"; readonly bytes: Uint8Array };

/** BOOLEAN, encoded as `ff` or `00`. */
export const boolean = (value: boolean): Value => ({ type: "boolean", value });

/**
 * INTEGER. A `number` must be a safe integer. A `Uint8Array` is an unsigned big-endian magnitude,
 * such as an RSA modulus: leading zeros are dropped and a sign byte is added when needed.
 */
export const integer = (value: bigint | number | Uint8Array): Value => ({ type: "integer", value });

/** ENUMERATED, encoded like an INTEGER. */
export const enumerated = (value: bigint | number): Value => ({ type: "enumerated", value });

/**
 * BIT STRING. DER requires the `unusedBits` trailing bits of the last byte to be zero.
 *
 * @param unusedBits - 0 to 7, and 0 for an empty string. Keys and signatures always use 0.
 */
export const bitString = (bytes: Uint8Array, unusedBits = 0): Value => ({ type: "bitString", bytes, unusedBits });

/** OCTET STRING. */
export const octetString = (bytes: Uint8Array): Value => ({ type: "octetString", bytes });

const nullValue = (): Value => ({ type: "null" });
/** NULL, as in the parameters of many AlgorithmIdentifiers. */
export { nullValue as null };

/** OBJECT IDENTIFIER in dotted decimal, such as `"2.5.4.3"`. */
export const oid = (value: string): Value => ({ type: "oid", value });

/** UTF8String. The text must be well formed, without lone surrogates. */
export const utf8String = (value: string): Value => ({ type: "string", kind: "utf8", value });
/** PrintableString: letters, digits, space and `'()+,-./:=?`. */
export const printableString = (value: string): Value => ({ type: "string", kind: "printable", value });
/** IA5String: ASCII, as used for email addresses, DNS names and URIs. */
export const ia5String = (value: string): Value => ({ type: "string", kind: "ia5", value });
/** NumericString: digits and space. */
export const numericString = (value: string): Value => ({ type: "string", kind: "numeric", value });
/** BMPString: UTF-16BE, limited to the Basic Multilingual Plane. */
export const bmpString = (value: string): Value => ({ type: "string", kind: "bmp", value });

/** UTCTime for whole seconds in 1950 to 2049. Pass a Date or Unix seconds. */
export const utcTime = (value: Date | number): Value => ({ type: "time", kind: "utc", value });
/** GeneralizedTime for whole seconds in years 0 to 9999, without fractions. Pass a Date or Unix seconds. */
export const generalizedTime = (value: Date | number): Value => ({ type: "time", kind: "generalized", value });

/**
 * A certificate or CRL time as RFC 5280 requires: UTCTime through 2049 and GeneralizedTime from 2050.
 *
 * @param value - A Date or Unix seconds.
 */
export function time(value: Date | number): Value {
  const ms = typeof value === "number" ? value * 1000 : value.getTime();
  return new Date(ms).getUTCFullYear() < 2050 ? utcTime(value) : generalizedTime(value);
}

/** SEQUENCE or SEQUENCE OF, in the given order. */
export const sequence = (...items: Value[]): Value => ({ type: "sequence", items });

/** SET or SET OF. `Der.encode` sorts the encoded items, as DER requires. */
export const set = (...items: Value[]): Value => ({ type: "set", items });

/** Wrap a value in a context-specific EXPLICIT tag, such as `[0]` for a certificate version. */
export const explicit = (tag: number, value: Value): Value => ({ type: "explicit", tag, value });

/**
 * Replace a value's tag with a context-specific IMPLICIT tag, keeping its primitive or
 * constructed form. For example, `implicit(2, ia5String("example.com"))` is a dNSName.
 */
export const implicit = (tag: number, value: Value): Value => ({ type: "implicit", tag, value });

/**
 * One element that is already DER encoded, such as `element.raw` from `Der.parse`. `Der.encode`
 * checks it and copies it unchanged, so signed data such as a TBSCertificate keeps its exact bytes.
 */
export const raw = (bytes: Uint8Array): Value => ({ type: "raw", bytes });
