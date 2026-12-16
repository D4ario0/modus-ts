/**
 * X.509 certificates on `node:crypto`: parse, read the fields legacy systems need, and check chains.
 * @module
 */
import { X509Certificate, createPublicKey, webcrypto } from "node:crypto";
import { node } from "../Crypto/internal.ts";

export { X509Certificate };

/** Parse a PEM string or DER bytes. */
export const parse = (certificate: string | Uint8Array) =>
  node("x509.parse", () => new X509Certificate(certificate), "InvalidArgument");

/** The fields most callers read. */
export interface Info {
  readonly subject: string;
  readonly issuer: string;
  readonly serialNumber: string;
  readonly validFrom: Date;
  readonly validTo: Date;
  readonly fingerprint256: string;
  /** The subject public key as a JWK, read through `createPublicKey` (a direct export crashes workerd). */
  readonly publicKey: webcrypto.JsonWebKey;
}

/** Read the certificate fields. */
export const info = (certificate: X509Certificate) => node("x509.info", (): Info => ({
  subject: certificate.subject,
  issuer: certificate.issuer,
  serialNumber: certificate.serialNumber,
  validFrom: new Date(certificate.validFrom),
  validTo: new Date(certificate.validTo),
  fingerprint256: certificate.fingerprint256,
  publicKey: createPublicKey(certificate.toString()).export({ format: "jwk" }),
}));

/** Does `issuer` look like the issuer of `certificate` (names and key identifiers)? */
export const checkIssued = (certificate: X509Certificate, issuer: X509Certificate) =>
  node("x509.checkIssued", () => certificate.checkIssued(issuer));

/** Is `certificate` signed by `issuer`'s key? Checks the signature only, not dates or constraints. */
export const verifiedBy = (certificate: X509Certificate, issuer: X509Certificate) =>
  node("x509.verifiedBy", () => certificate.verify(issuer.publicKey));
