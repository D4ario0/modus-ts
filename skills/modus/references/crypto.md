# Crypto

Install `@modus.ts/crypto` alongside `modus.ts`. Import directly from `@modus.ts/crypto` in browsers, Workers and Node. Web Crypto operations return `Promise<Result<…, CryptoError>>`. The shared `SecureRandom` module is synchronous.

- Use `@modus.ts/crypto/Sync` for synchronous primitives with byte keys: incremental hashing, BLAKE3, ChaCha, scrypt, Ed25519 and ECDSA signatures, X25519 and ECDH. For example, `Hash.sha256("hello")` returns bytes immediately.
- Use `@modus.ts/pki` for certificates, PKCS#12 keystores, public and private key containers and DER, for example `X509.parse(pem)`. Use `@modus.ts/node/Pki` when you require OpenSSL. Use `X509.verify` for one signature and `Chain.validate(leaf, { trustAnchors, intermediates })` for a certificate path. Never trust peer-supplied roots. For revocation, fetch evidence yourself and pass `revocation: { crls, responses }` with parsed `Crl` and `Ocsp` values. Omission disables checking. To issue, use `Key.generate`, `Csr.create`/`Csr.parse`/`Csr.verify`, `X509.create(options, { key, certificate })` (omit `certificate` to self-sign) and `Pkcs12.create({ key, certificates }, password)`. These return DER; verify a CSR before copying its names into a certificate. For document signatures use `Cms.sign(content, { key, certificate }, { detached: true })` and `Cms.verify(Cms.parse(p7s).getOrThrow(), { content })`, then `Chain.validate` each returned `signer.certificate`; `Cms.bundle`/`Cms.parse` handle `.p7b`. For RFC 3161: `Tsp.request(data)`, POST `request.der` yourself, then `Tsp.verifyResponse(Tsp.parseResponse(bytes).getOrThrow(), request)`; CAdES-T uses `Tsp.request(signerInfo.signature)`, `Tsp.attach` and `Tsp.signatureTimestamps`; validate signer certificates with `Chain.validate(cert, { now: stamp.time, ... })`. On Workers, build `Chain.trustStore(roots)` and `X509.signatureCache()` once per isolate and pass `{ trustAnchors: store, cache, ecdsa: "web" }`; use `Key.readPrivateAsync`, `Key.encryptPkcs8Async` and `Pkcs12.parseAsync`/`identityAsync`/`createAsync` for Web Crypto PBKDF2.
- `@modus.ts/node/Crypto` is a separate native adapter with its own signatures. For example, its `Hash.digest` returns a synchronous `Result`.

| Task | Module |
|---|---|
| SHA-2 fingerprint (and `Hash.sha1` for legacy formats only) | `Hash` |
| Authenticate messages with a shared key | `Mac` (HMAC) |
| Random bytes, integers, shuffles, identifiers | `SecureRandom` (not `Random`, which is non-cryptographic) |
| Encrypt and authenticate | `Aead` (AES-GCM) |
| Sign / verify with a key pair | `Signature` (Ed25519 default; ECDSA P-256; RSA-PSS; RSASSA-PKCS1-v1_5) |
| Store and check passwords | `Password` |
| Derive keys from a secret | `Kdf` (HKDF, PBKDF2) |
| Shared secret with a peer | `KeyAgreement` (X25519, P-256 ECDH) |
| Import/export keys (raw, JWK, SPKI, PKCS#8, PEM) | `KeyFormat` |
| Wrap keys for transport | `KeyWrap` (AES-KW, RSA-OAEP) |
| AES-CTR / AES-CBC for an existing protocol | `Cipher`. These don't detect tampering; verify the protocol's MAC first. |

## Encrypt and decrypt

```ts
import { Aead } from "@modus.ts/crypto";
import { Base64, Utf8 } from "modus.ts";
import { Result } from "modus.ts";

const seal = (message: string, key: CryptoKey) =>
  Result.gen(async function* () {
    const sealed = yield* Result.await(Aead.encrypt(message, key, { additionalData: "notes/v1" }));
    return Result.ok({ iv: Base64.encodeUrl(sealed.iv), ciphertext: Base64.encodeUrl(sealed.ciphertext) });
  });

const open = (record: { iv: string; ciphertext: string }, key: CryptoKey) =>
  Result.gen(async function* () {
    const iv = yield* Base64.decodeUrl(record.iv);
    const ciphertext = yield* Base64.decodeUrl(record.ciphertext);
    const bytes = yield* Result.await(Aead.decrypt({ iv, ciphertext }, key, { additionalData: "notes/v1" }));
    return Utf8.decode(bytes);
  });
```

Create keys with `Aead.generateKey()` or import bytes with `Aead.key(bytes)`; store them apart from
the data. Each call picks a fresh 12-byte IV; store it beside the ciphertext. Additional data is
authenticated but not encrypted: use it to bind ciphertext to its context (record type, version).

## Sign and verify

```ts
const result = await Signature.verify(data, signature, publicKey);
result.match({ ok: valid => (valid ? "verified" : "mismatch"), err: e => e.reason._tag });
```

Signer and verifier must use the exact same bytes. `Ok(false)` means a mismatch; `Err` means the
operation itself failed (bad key, unsupported algorithm).

## Passwords

`Password.hash(password)` returns one string (version, 16-byte salt, iterations, 32-byte hash) using
PBKDF2-HMAC-SHA-256 with 600,000 iterations by default. Store the whole string.
`Password.verify(candidate, stored)` → `Ok(true | false)`; it rejects malformed records and iteration
counts outside 600,000–2,000,000 before doing expensive work.

Passwords and PKCS#12 / PKCS#8 passwords are accepted plain or as `Redacted<string>` (`Password.hash/verify`, `Kdf.pbkdf2/scrypt`, `Pkcs12.parse/identity/create`, `Key.readPrivate({ password })`, `Key.encryptPkcs8`). Wrap them so a logged options object or error shows `REDACTED` instead of the password. A wiped `Redacted` raises a `Panic`, not a wrong-password error.

## Keys and errors

- Secret and private keys are non-extractable by default. Pass `extractable: true` at creation or import to export or wrap them.
- `KeyAgreement` gives 32 bytes of shared secret: authenticate the peer's public key separately and run it through `Kdf.hkdf` with a distinct context string per purpose.
- Every operation can fail with `CryptoError`. Inspect `error.operation` and `error.reason._tag` to tell an unsupported algorithm from an invalid key or failed decryption. Algorithm support depends on the host; `WebCrypto.get()` finds the provider.
- Compare secrets with `Bytes.equalsConstantTime`, never `===` on strings.
