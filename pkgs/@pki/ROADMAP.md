# @modus.ts/pki roadmap

Goal: a well-rounded PKI library in pure TypeScript, built on `@modus.ts/crypto`. The scope was
drawn from [PKI.js](https://github.com/PeculiarVentures/PKI.js) and
[forge](https://github.com/digitalbazaar/forge), keeping Modus conventions: functions over readonly
plain data, typed `Result` errors, bounded parsing and no class hierarchy.

Status: ✅ done · 🚧 in progress · ⬜ not started

| # | Step | Status |
|---|---|---|
| 1 | Foundation: DER writer and PEM | ✅ |
| 2 | Keys beyond RSA | 🚧 **← we are here** |
| 3 | Complete X.509 and signature verification | ⬜ |
| 4 | Chain validation | ⬜ |
| 5 | Revocation: CRL and OCSP | ⬜ |
| 6 | Creating CSRs, certificates and PKCS#12 | ⬜ |
| 7 | CMS / PKCS#7 SignedData | ⬜ |
| 8 | RFC 3161 timestamps | ⬜ |

Recommended order: 1–4 first, which makes the package complete for reading and verifying. Then 7
(CMS) for document signing, then 5 (revocation). Steps 6 and 8 come last.

## 1. Foundation ✅

Nothing that creates or re-signs data can be built without encoding.

- [x] `Asn1` value builders and `Der.encode`: canonical DER, one `Result` with the path of the
  first invalid value, `Asn1.raw` to embed parsed elements unchanged.
- [x] `Pem`: `decode` by label, `decodeAll` for bundles, `encode` with 64-column lines; rejects
  RFC 1421 headers.
- [x] `X509.parse` reads PEM through `Pem`.
- [x] Fixed `Base64.decode` in `modus.ts` to require padding, as documented.

## 2. Keys beyond RSA 🚧

- [x] `@modus.ts/crypto`: `Sync.Signature` (Ed25519, ECDSA P-256/384/521) and `Sync.KeyAgreement`
  (X25519, ECDH) on `@noble/curves`, interoperable with Node, OpenSSL and Web Crypto.
- [ ] `Key` module replacing `RsaKey`: read and write SPKI, PKCS#8, encrypted PKCS#8 (PBES2),
  PKCS#1 and SEC1 for RSA, RSA-PSS, EC P-256/384/521 and Ed25519.
- [ ] Validate EC points on import, decompress compressed points, derive a missing SEC1 public key.
- [ ] `Key.matches` for every key type, to pair a private key with its certificate.
- [ ] `Pkcs12.identity` selects EC and Ed25519 signers, not only RSA.

## 3. Complete X.509 ⬜

Reference: PKI.js `Certificate`, `Extension`, `ExtensionValueFactory` and its extension types.

- [ ] Extensions: BasicConstraints, ExtKeyUsage, SubjectAltName (`GeneralName`),
  Authority/Subject KeyIdentifier, CRLDistributionPoints, AuthorityInfoAccess,
  CertificatePolicies, NameConstraints, QCStatements.
- [ ] Raw extension list with critical flags. Reject unknown critical extensions.
- [ ] EC and Ed25519 subject keys, not only RSA.
- [ ] `X509.verify(certificate, issuer)`: async through Web Crypto (needed for RSA); ECDSA DER
  signatures and RSA-PSS parameters.

## 4. Chain validation ⬜

Reference: PKI.js `CertificateChainValidationEngine`, forge `verifyCertificateChain`.

- [ ] Path building from a trust store and intermediates.
- [ ] RFC 5280 basic path validation: validity, name chaining, BasicConstraints and pathLen,
  `keyCertSign`, NameConstraints, signatures.
- [ ] Policy processing deferred: complex and rarely needed.
- [ ] Conformance: the NIST PKITS suite (PKI.js `*.pkits.spec.ts`).

## 5. Revocation ⬜

Reference: PKI.js `CertificateRevocationList`, `OCSPRequest`, `OCSPResponse`, `BasicOCSPResponse`.

- [ ] CRL parsing, signature check and revocation lookup.
- [ ] OCSP: build requests, parse and verify responses. Fetching stays with the caller (`@modus.ts/http`).

## 6. Creating things ⬜

Reference: PKI.js `CertificationRequest`, forge `x509.js` and `pkcs12.js`.

- [ ] CSR (PKCS#10): create and parse.
- [ ] Certificate builder: self-signed and small internal CAs.
- [ ] PKCS#12 export.
- [ ] Generate test fixtures in TypeScript instead of `test/fixtures/signer.sh`.

## 7. CMS / PKCS#7 ⬜

Reference: PKI.js `SignedData`, `SignerInfo`; forge `pkcs7.js`.

- [ ] `SignedData` verify and sign: detached `.p7s`, `.p7b` certificate bundles, CAdES basics.
- [ ] `EnvelopedData` (encryption to a certificate) later, if needed.

## 8. Timestamps ⬜

Reference: PKI.js `TimeStampReq`, `TimeStampResp`, `TSTInfo`.

- [ ] RFC 3161 requests and responses, `TSTInfo` verification. Needed for long-term signatures
  (CAdES-T, XAdES-T, PAdES).

## Not taking

- Primitives (AES, DES, RC2, SHA, HMAC, PBKDF2, RSA, PRNG, big integers): `@modus.ts/crypto` covers
  them, and 3DES/RC2 stay internal to PKCS#12.
- forge networking and utilities (TLS, HTTP, XHR, sockets, logging, base-N).
- PKI.js `PkiObject`/`Schema` class hierarchy and `CryptoEngine`: we use functions, plain data and a
  provider parameter.
- noble-curves `der.ts`, `webcrypto.ts`, secp256k1, BLS, BN254, FROST, OPRF, Poseidon, hash-to-curve.
  Ed448 can be added later if needed.
- Niche formats: attribute certificates, Certificate Transparency SCTs, EnvelopedData recipient variants.

## Rules for every step

- Take ideas, test vectors and fixtures, not code. PKI.js is BSD-3; forge is BSD-3/GPL. Credit any
  direct port in `THIRD_PARTY.md`.
- Test against OpenSSL, Node and published vectors, not only against ourselves.
- Nothing has shipped: rename and restructure freely, with no compatibility shims.
