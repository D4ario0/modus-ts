import { Result } from "modus.ts/Result";
import { fail, type CryptoError } from "../../internal.ts";
import * as Rsa from "../Rsa.ts";
import * as X509 from "../X509.ts";
import type { Contents } from "./pkcs12.ts";

export interface Identity extends Rsa.PublicKey {
  readonly privateKeyPkcs8: Uint8Array;
  readonly certificateDer: Uint8Array;
  readonly issuerName: string;
  readonly serialNumber: string;
  readonly notBefore: number;
  readonly notAfter: number;
}

const operation = "Pkcs12.identity";
const invalidTime = () => fail(operation, "InvalidArgument", "Expected finite Unix seconds");

/** Select a unique RSA document signer. Returned bytes are independent of the supplied bags. */
export function selectIdentity(contents: Contents, now: number): Result<Identity, CryptoError> {
  if (!Number.isFinite(now)) return invalidTime();
  const keys = new Map<string, Uint8Array>();
  const keyId = (key: Rsa.PublicKey) => key.modulus.join(",") + ":" + key.exponent.join(",");
  for (const bag of contents.keys) {
    const rsa = Rsa.fromPkcs8(bag.value);
    if (rsa.ok) {
      const id = keyId(rsa.value);
      if (keys.has(id)) return fail(operation, "InvalidKey", "Duplicate RSA key");
      keys.set(id, bag.value);
    }
  }
  if (!keys.size) return fail(operation, "InvalidKey", "No RSA private key");
  let match: Identity | undefined;
  for (const bag of contents.certificates) {
    const parsed = X509.parse(bag.value);
    if (!parsed.ok) return parsed;
    const cert = parsed.value;
    if (!cert.rsa || !cert.canSign) continue;
    const key = keys.get(keyId(cert.rsa));
    if (!key) continue;
    if (match) return fail(operation, "InvalidCertificate", "Ambiguous RSA signing identity");
    match = {
      privateKeyPkcs8: key, certificateDer: bag.value, ...cert.rsa,
      issuerName: cert.issuer, serialNumber: cert.serialNumber,
      notBefore: cert.notBefore, notAfter: cert.notAfter,
    };
  }
  if (!match) return fail(operation, "InvalidCertificate", "No matching RSA signing certificate");
  if (now < match.notBefore) return fail(operation, "InvalidCertificate", "Certificate is not yet valid");
  if (now > match.notAfter) return fail(operation, "InvalidCertificate", "Certificate expired");
  return Result.ok({
    ...match,
    privateKeyPkcs8: new Uint8Array(match.privateKeyPkcs8),
    certificateDer: new Uint8Array(match.certificateDer),
  });
}

export function identityReader(read: (bytes: Uint8Array, password: string) => Result<Contents, CryptoError>) {
  return (bytes: Uint8Array, password: string, now: number): Result<Identity, CryptoError> => {
    if (!Number.isFinite(now)) return invalidTime();
    return read(bytes, password).flatMap(contents => {
      try {
        return selectIdentity(contents, now);
      } finally {
        for (const key of contents.keys) key.value.fill(0);
      }
    });
  };
}
