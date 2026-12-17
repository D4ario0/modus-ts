import type { KeyObject, X509Certificate } from "node:crypto";
import type { Redacted } from "modus.ts/Redacted";
import { Result } from "modus.ts/Result";
import { CryptoError } from "@modus.ts/crypto/CryptoError";
import { unredact } from "@modus.ts/crypto/internal";
import { checkEnvelope, identityReader, type Contents } from "@modus.ts/pki/internal/pkcs12";
import { fail } from "../Crypto/internal.ts";

// Optional in Node before 26.10 and in Workers. Older @types/node omit the binding.
export type NativeParser = (bytes: Uint8Array, options: { passphrase: string }) => {
  privateKey: KeyObject | null;
  certificate: X509Certificate | null;
  additionalCertificates: X509Certificate[];
};

function nativeError(cause: unknown) {
  const code = cause instanceof Error && "code" in cause ? cause.code : undefined;
  const operation = "Pkcs12.identity";
  if (code === "ERR_OSSL_PKCS12_MAC_VERIFY_FAILURE")
    return new CryptoError({ operation, kind: "IntegrityFailed", message: "Incorrect password or damaged PKCS#12 file" });
  if (code === "ERR_CRYPTO_UNSUPPORTED_OPERATION" || code === "ERR_OSSL_EVP_UNSUPPORTED")
    return new CryptoError({ operation, kind: "UnsupportedAlgorithm", message: "Unsupported PKCS#12 algorithm" });
  return new CryptoError({ operation, kind: "ProviderError", cause, message: "Native PKCS#12 import failed" });
}

const readSingle = Result.fn(function* (parse: NativeParser, bytes: Uint8Array, password: string) {
  yield* checkEnvelope(bytes, password);
  const bundle = yield* Result.try(() => parse(bytes, { passphrase: password }), nativeError);
  const { privateKey, certificate, additionalCertificates } = bundle;
  if (!privateKey || !["rsa", "rsa-pss", "ec", "ed25519"].includes(privateKey.asymmetricKeyType ?? ""))
    return fail("Pkcs12.identity", "InvalidKey", "Expected an RSA, EC or Ed25519 private key");
  if (!certificate)
    return fail("Pkcs12.identity", "InvalidCertificate", "Missing matching certificate");
  return Result.try(() => {
    const certificates = [certificate, ...additionalCertificates].map(cert => ({ value: cert.raw }));
    const value = privateKey.export({ type: "pkcs8", format: "der" });
    return { keys: [{ value }], certificates };
  }, nativeError);
});

export interface IdentityOptions {
  /** Only for trusted files known to contain one key and bounded derivation costs. */
  readonly trustedSingleKey?: boolean;
}

export function makeIdentity(
  readAll: (bytes: Uint8Array, password: string | Redacted<string>) => Result<Contents, CryptoError>,
  native: NativeParser | undefined,
) {
  const full = identityReader(readAll);
  const single = typeof native === "function"
    ? identityReader((bytes, password) => readSingle(native, bytes, unredact(password)))
    : undefined;
  return (bytes: Uint8Array, secret: string | Redacted<string>, now: number, options: IdentityOptions = {}) => {
    const password = unredact(secret);
    if (single && Object.hasOwn(options, "trustedSingleKey") && options.trustedSingleKey === true)
      return single(bytes, password, now);
    return full(bytes, password, now);
  };
}
