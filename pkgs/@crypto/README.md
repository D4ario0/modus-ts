# @modus.ts/crypto

```sh
pnpm add @modus.ts/crypto modus.ts
```

Start with **`@modus.ts/crypto`** in browsers, Workers and Node. Use the same imports when you move between runtimes.

```ts
import { Hash, SecureRandom } from "@modus.ts/crypto";

const digest = await Hash.digest("hello"); // SHA-256, Result<Uint8Array, CryptoError>
const id = SecureRandom.uuidV4();          // synchronous Result
```

## When to use another import

| Need | Import from | Example |
|---|---|---|
| Web Crypto, including AES-GCM, signatures, passwords and `CryptoKey` operations | `@modus.ts/crypto` | `await Aead.generateKey()` |
| Random bytes or IDs, even in synchronous code | `@modus.ts/crypto` | `SecureRandom.randomBytes(32)` |
| Synchronous primitives, incremental hashing, BLAKE3, ChaCha or scrypt | `@modus.ts/crypto/Sync` | `Hash.sha256("hello")` |
| AES, 3DES or RC2 PKCS#12 in TypeScript | `@modus.ts/crypto/Sync` | `Pkcs12.parse(file, password)` |
| PKCS#12 with native acceleration | `@modus.ts/node/Crypto` | `Pkcs12.parse(file, password)` |
| Portable X.509 field inspection | `@modus.ts/crypto/Sync` | `X509.parse(pem)` |
| Certificate signature checks or an OpenSSL requirement | `@modus.ts/node/Crypto` | `X509.verifiedBy(cert, issuer)` |

For example, when a message arrives in chunks, keep one incremental hasher.

```ts
import { Hash } from "@modus.ts/crypto/Sync";

const digest = Hash.sha256.create()
  .update("he")
  .flatMap(hash => hash.update("llo"))
  .flatMap(hash => hash.digest()); // Result<Uint8Array, CryptoError>
```

Web Crypto operations return a promise of a `Result`. Sync works with byte keys and returns plain values or a `Result` for expected failures. The Node adapter has its own signatures. For example, `Hash.digest("SHA-256", "hello")` returns a synchronous `Result`.

## Existing imports

`@modus.ts/crypto/Web`, the root `Web` namespace and the browser package’s `Crypto` all expose the same Web Crypto operations. Replace `Web.Hash.digest` or browser `Crypto.Hash.digest` with `Hash.digest` imported from the root. For existing `Sync.Hash` calls, use `import * as Sync from "@modus.ts/crypto/Sync"`. Node’s `Crypto` is a separate adapter.

## Default operations

| Module | Use it for |
|---|---|
| `Hash` | `digest` over SHA-256/384/512, and `sha1` for legacy formats |
| `Mac` | HMAC with a `CryptoKey` |
| `Aead` | AES-GCM encryption |
| `Cipher` | AES-CBC and AES-CTR, unauthenticated, for interoperability |
| `Signature` | Ed25519, ECDSA, RSA-PSS and RSASSA-PKCS1-v1_5 |
| `Kdf`, `Password` | HKDF and PBKDF2, and salted password hashing |
| `KeyAgreement`, `KeyFormat`, `KeyWrap` | X25519 and ECDH, key conversion (JWK, PEM, SPKI, PKCS#8, raw) and wrapping |

## `Sync`

| Module | Use it for |
|---|---|
| `Hash` | SHA-256/384/512, SHA3-256/512, BLAKE2b, BLAKE2s and BLAKE3. Each is a `Hasher`: call it, or `create()` for incremental |
| `Mac` | `hmac(hasher, key, data)` and a constant-time `verify`, over any `Hasher` |
| `Kdf` | `hkdf`, `pbkdf2` and `scrypt` |
| `Aead` | `make(algorithm, key)` returns a `Result` containing `{ seal, open }` for AES-GCM, ChaCha20-Poly1305 and XChaCha20-Poly1305 |
| `Rsa` | Read public components from PKCS#1, PKCS#8 or SPKI DER and compare keys |
| `Pkcs12` | Authenticate a PFX, decrypt AES, 3DES or RC2 and extract keys, certificates and bag attributes |
| `X509` | Read a PEM or DER certificate, including distinguished names, validity, key usage, SPKI and RSA components |
| `Der` | Read ASN.1 elements from certificates and key files, with optional BER support for older containers |
| `Legacy` | `Legacy.Hash` (SHA-1, MD5, RIPEMD-160), `Legacy.Kdf.pkcs12` and `Legacy.Cipher` (AES, 3DES and RC2 in CBC mode), for existing data. HMAC, HKDF and PBKDF2 over SHA-1 work through `Mac` and `Kdf` |

`SecureRandom` (random bytes, integers, shuffling and identifiers) is exported from the package root. It is
already synchronous, so both entry points share it. `CryptoError` and `isCryptoError` come from the root too.

## Rules

- One-shot hashes and HMACs return plain values. Incremental `update` and `digest`, all KDF calls, and cipher creation, encryption and decryption return a `Result` with a `CryptoError` on failure. Inspect `error.reason._tag` for invalid keys, invalid arguments or provider failures.
- By default, `Sync.Aead` draws a fresh random nonce and returns it as `iv`, the same shape as `Web.Aead`.
  AES-GCM output from either side opens on the other, and the tests check this against Node's own crypto.
- Synchronous legacy algorithms are in `Sync.Legacy` on purpose. Do not choose them for new designs.
- A Web Crypto provider is looked up at call time, so importing the package has no side effects.
  `@modus.ts/crypto/WebCrypto` exposes the lookup and lets you pass a provider.
- Use `Sync.X509` for portable certificate inspection. The Node adapter also exposes issuer and signature checks and 3DES-CBC.

## Importing PKCS#12 files

```ts
import { Pkcs12 } from "@modus.ts/crypto/Sync";

const certificates = Pkcs12.parse(file, password).map(contents => contents.certificates);
```

The TypeScript and Node readers return bags with DER bytes in `value` plus optional `friendlyName` and `localKeyId`. Compare RSA components with `Rsa.matches` before pairing a key and certificate. See the [Sync guide](docs/Sync.mdx) for limits and examples.

`@modus.ts/crypto/Legacy` exposes the same primitives as `Sync.Legacy`. Bound CBC instances reject a second encryption. Use a fresh IV for each message.
