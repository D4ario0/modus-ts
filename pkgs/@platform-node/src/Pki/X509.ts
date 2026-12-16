/**
 * Parse certificates, inspect their fields and check individual issuer signatures.
 * These checks do not establish trust in a certificate chain.
 * @module
 */
import { X509Certificate, createPublicKey, webcrypto } from "node:crypto";
import { node } from "../Crypto/internal.ts";

export { X509Certificate };

/**
 * Parse a PEM string or DER bytes.
 * @category parsing
 */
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

/**
 * Read the certificate fields.
 * @category inspection
 */
export const info = (certificate: X509Certificate) => node("x509.info", (): Info => ({
  subject: certificate.subject,
  issuer: certificate.issuer,
  serialNumber: certificate.serialNumber,
  validFrom: new Date(certificate.validFrom),
  validTo: new Date(certificate.validTo),
  fingerprint256: certificate.fingerprint256,
  publicKey: createPublicKey(certificate.toString()).export({ format: "jwk" }),
}));

/**
 * Check issuer names and key identifiers without verifying the signature. See {@link verifiedBy}.
 * @category verification
 */
export const checkIssued = (certificate: X509Certificate, issuer: X509Certificate) =>
  node("x509.checkIssued", () => certificate.checkIssued(issuer));

/**
 * Verify the signature with the issuer’s public key. This does not check dates or constraints.
 * @category verification
 */
export const verifiedBy = (certificate: X509Certificate, issuer: X509Certificate) =>
  node("x509.verifiedBy", () => certificate.verify(issuer.publicKey));
