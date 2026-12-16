# @modus.ts/pki

Read and write DER and PEM, and read RSA key containers, X.509 certificates and PKCS#12 keystores in pure TypeScript.

```sh
pnpm add @modus.ts/pki @modus.ts/crypto modus.ts
```

Use **`@modus.ts/pki`** when you work with the formats around keys: certificates, keystores and the ASN.1 they are made of. Hashing, encryption and signing stay in `@modus.ts/crypto`, which this package builds on. Everything here is synchronous pure TypeScript, so it behaves the same in browsers, Workers and Node.

```ts
import { Pkcs12, X509 } from "@modus.ts/pki";

const signer = Pkcs12.identity(pfx, password, Date.now() / 1000); // Result<Identity, CryptoError>
const subject = signer.flatMap(s => X509.parse(s.certificateDer)).map(cert => cert.subject);
```

| Module | Use it for |
|---|---|
| `Pkcs12` | Authenticate a PFX, decrypt AES, 3DES or RC2 and extract keys, certificates and bag attributes, or pick one RSA signing identity |
| `X509` | Read a PEM or DER certificate, including distinguished names, validity, key usage, SPKI and RSA components |
| `RsaKey` | Read RSA public components from PKCS#1, PKCS#8 or SPKI DER and compare keys |
| `Der` | Read ASN.1 elements, with optional BER for older containers, and encode `Asn1` values as DER |
| `Asn1` | Describe ASN.1 values to encode: integers, OIDs, strings, times, sequences, sets and tagged fields |
| `Pem` | Read and write PEM text, including bundles and files with explanatory text |

## When to use another import

| Need | Import from | Example |
|---|---|---|
| Sign or verify with a key from a keystore | `@modus.ts/crypto` | `KeyFormat.decode(signer.privateKeyPkcs8, "pkcs8", ...)` |
| PKCS#12 with native PBKDF2 and AES, or Node's own parser | `@modus.ts/node/Pki` | `Pkcs12.identity(file, password, now)` |
| Certificate signature and issuer checks on OpenSSL | `@modus.ts/node/Pki` | `X509.verifiedBy(cert, issuer)` |

## Trust

Parsing establishes structure, not trust. `X509.parse` does not verify signatures, and `Pkcs12.identity` checks KeyUsage and the validity window only. Check the chain, extended key usage and revocation before relying on an identity.

## Handling failures

Every reader returns a `Result`. Certificate and keystore failures are a `CryptoError`: inspect `error.reason._tag` for `IntegrityFailed` (wrong password or damaged file), `InvalidCertificate`, `InvalidKey`, `UnsupportedAlgorithm` or `InvalidArgument`. `Der` functions return `Der.MalformedDer` with the byte offset of the problem.

## Roadmap

See [ROADMAP.md](ROADMAP.md) for what is planned and what is done.

## Tests

`test/fixtures` holds synthetic keystores. `test/fixtures/signer.sh` regenerates the `signer/` set with OpenSSL 3.4 or newer. `bench/pkcs12.mjs` compares the TypeScript reader with the Node adapter.
