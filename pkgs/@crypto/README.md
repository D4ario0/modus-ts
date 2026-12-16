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
| Synchronous Ed25519 or ECDSA signatures, X25519 or ECDH, with byte keys | `@modus.ts/crypto/Sync` | `Signature.sign("Ed25519", key, data)` |
| Certificates, PKCS#12 keystores, RSA key containers or DER | `@modus.ts/pki` | `X509.parse(pem)` |

For example, when a message arrives in chunks, keep one incremental hasher.

```ts
import { Hash } from "@modus.ts/crypto/Sync";

const digest = Hash.sha256.create()
  .update("he")
  .flatMap(hash => hash.update("llo"))
  .flatMap(hash => hash.digest()); // Result<Uint8Array, CryptoError>
```

Web Crypto operations return a promise of a `Result`. Sync works with byte keys and returns plain values or a `Result` for expected failures. The Node adapter has its own signatures. For example, `Hash.digest("SHA-256", "hello")` returns a synchronous `Result`.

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
| `Signature` | `sign` and `verify` with Ed25519 and ECDSA on P-256, P-384 and P-521, in raw or DER format; `generateKey` and `publicKey` |
| `KeyAgreement` | `derive` a shared secret with X25519 or ECDH on P-256, P-384 and P-521; `generateKey` and `publicKey` |
| `Legacy` | `Legacy.Hash` (SHA-1, MD5, RIPEMD-160) and `Legacy.Cipher.aesCbc`, for existing data. HMAC, HKDF and PBKDF2 over SHA-1 work through `Mac` and `Kdf` |

`SecureRandom` (random bytes, integers, shuffling and identifiers) is exported from the package root. It is
already synchronous, so both entry points share it. `CryptoError` and `isCryptoError` come from the root too.

## Rules

- One-shot hashes and HMACs return plain values. Incremental `update` and `digest`, all KDF calls, and cipher creation, encryption and decryption return a `Result` with a `CryptoError` on failure. Inspect `error.reason._tag` for invalid keys, invalid arguments or provider failures.
- By default, `Sync.Aead` draws a fresh random nonce and returns it as `iv`, the same shape as the root `Aead`.
  AES-GCM output from either side opens on the other, and the tests check this against Node's own crypto.
- Synchronous legacy algorithms are in `Sync.Legacy` on purpose. Do not choose them for new designs.
- A Web Crypto provider is looked up at call time, so importing the package has no side effects.
  `@modus.ts/crypto/WebCrypto` exposes the lookup and lets you pass a provider.
- Certificates, keystores and DER parsing are in `@modus.ts/pki`, which builds on this package.

## Legacy

`Sync.Legacy` holds algorithms that existing formats require. A bound AES-CBC instance rejects a second encryption. Use a fresh IV for each message.
