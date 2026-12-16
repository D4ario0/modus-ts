---
title: Cryptography
description: Choose a crypto module, encrypt a message, verify a signature and store passwords with Web Crypto.
---

Use these recipes to encrypt data, check signatures, store passwords and generate secure identifiers. Install `@modus.ts/crypto` next to `modus.ts`; it works in browsers, Workers and Node:

```ts
import { Aead, Hash, Password, SecureRandom, Signature } from "@modus.ts/crypto";
```

Web Crypto operations return an `AsyncResult<…, CryptoError>`. Await it for a `Result`, or `yield*` it inside an async `Result.gen`. `SecureRandom` is synchronous, for example `SecureRandom.uuidV4()` returns `Result<string, CryptoError>`.

- Use `@modus.ts/crypto/Sync` for synchronous primitives with byte keys: incremental hashing, BLAKE3, ChaCha, scrypt, Ed25519 and ECDSA signatures, X25519 and ECDH. For example, `Hash.sha256("hello")` returns bytes immediately.
- Use `@modus.ts/pki` for certificates, PKCS#12 keystores, RSA key containers and DER, for example `X509.parse(pem)`. Use `@modus.ts/node/Pki` for certificate signature checks or when you require OpenSSL.
- `@modus.ts/node/Crypto` is a separate adapter over `node:crypto` with its own signatures. For example, `Hash.digest("SHA-256", bytes)` returns a synchronous `Result`.

Start with the task you have:

| Task | Module |
| --- | --- |
| Compute a SHA-2 fingerprint | `Hash.digest` |
| Authenticate messages using a shared key | `Mac` |
| Generate random bytes or identifiers | `SecureRandom` |
| Encrypt and authenticate a message | `Aead` |
| Sign with a private key and verify with a public key | `Signature` |
| Store and check a password | `Password` |
| Derive key material from a secret | `Kdf` |
| Establish a shared secret with a peer | `KeyAgreement` |
| Import or export a key | `KeyFormat` |
| Protect an extractable key for transport | `KeyWrap` |
| Interoperate with AES-CTR or AES-CBC protocols | `Cipher` |

## Encrypt a message

`Aead` uses [AES-GCM](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams), which both encrypts a message and detects tampering. The optional *additional data* is not encrypted, but it is authenticated: decryption fails unless the recipient supplies exactly the same bytes. Use it to tie a ciphertext to its context, such as a record type and version.

```ts
import { Base64, Result } from "modus.ts";
import { Aead } from "@modus.ts/crypto";

function seal(message: string, key: CryptoKey) {
  return Result.gen(async function* () {
    const sealed = yield* Aead.encrypt(message, key, { additionalData: "notes/v1" });
    return Result.ok({
      iv: Base64.encodeUrl(sealed.iv),
      ciphertext: Base64.encodeUrl(sealed.ciphertext),
    });
  });
}
```

Create a key with `await Aead.generateKey()`, or import existing key bytes with `await Aead.key(bytes)`, and store it apart from the data. Each call picks a fresh random 12-byte IV, which you store next to the ciphertext. The authentication tag is part of the ciphertext.

```ts
import { Utf8 } from "modus.ts";

function open(record: { iv: string; ciphertext: string }, key: CryptoKey) {
  return Result.gen(async function* () {
    const iv = yield* Base64.decodeUrl(record.iv);
    const ciphertext = yield* Base64.decodeUrl(record.ciphertext);
    const bytes = yield* Aead.decrypt({ iv, ciphertext }, key, { additionalData: "notes/v1" });
    return Utf8.decode(bytes);
  });
}
```

Reach for `Cipher` only when an existing protocol requires AES-CBC or AES-CTR. Neither mode detects tampering, so verify the protocol's own authentication tag over the IV and ciphertext before you decrypt.

## Verify a signature

The signer and the verifier must use exactly the same message bytes, and the public key must come from a source you trust. The default algorithm is Ed25519. ECDSA uses P-256 with SHA-256, and RSA-PSS uses SHA-256 with a 32-byte salt.

```ts
import { Signature } from "@modus.ts/crypto";

async function check(data: Uint8Array, signature: Uint8Array, publicKey: CryptoKey) {
  const result = await Signature.verify(data, signature, publicKey);
  return result.fold(
    valid => (valid ? "verified" : "mismatch"),
    error => error.reason._tag,
  );
}
```

## Store a password

To create a record, call `await Password.hash(password)`. It returns a single string containing a version, a fresh 16-byte salt, the iteration count and a 32-byte hash. Store the whole string. It uses PBKDF2-HMAC-SHA-256, which every Web Crypto host supports, with 600,000 iterations by default. See the [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) when choosing a password storage scheme.

```ts
import { Password } from "@modus.ts/crypto";

async function matches(candidate: string, stored: string) {
  const result = await Password.verify(candidate, stored);
  return result.fold(
    matched => (matched ? "match" : "mismatch"),
    error => error.reason._tag,
  );
}
```

Before doing any expensive work, `Password.verify` rejects malformed records and iteration counts outside 600,000 to 2,000,000. It only accepts records created by `Password.hash`.

## Manage keys

Secret and private keys are non-extractable by default, so they can't leak through an export. To export or wrap a key, set `extractable: true` when you create or import it. Unwrapped keys are non-extractable again by default.

- `KeyFormat` reads and writes raw bytes, JWK, SPKI, PKCS#8 and unencrypted PEM. Specify the algorithm and allowed usages on import.
- `KeyWrap` supports AES-KW and RSA-OAEP with SHA-256. Raw format is the default for symmetric keys.
- `KeyAgreement` derives a 32-byte shared secret using X25519 or P-256 ECDH. Authenticate the peer's public key separately. Use `Kdf.hkdf` with a distinct context string for each purpose.

## Handle runtime differences

`WebCrypto.get()` from `@modus.ts/crypto/WebCrypto` looks for a Web Crypto provider each time it is called, and which algorithms are available depends on the host. Every operation can return a `CryptoError`. Check `error.operation` and `error.reason._tag` to tell an unsupported algorithm from an invalid key or a failed decryption.
