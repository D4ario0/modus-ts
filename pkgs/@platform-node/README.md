# @modus.ts/node

Node capabilities for Modus: `Crypto` on `node:crypto`, `FileSystem` and `Path`. An optional `Logger` entry (`@modus.ts/node/Logger`) adds terminal and file sinks for `@modus.ts/log`.

Every operation returns a `Result`; throws are bugs.

```ts
import { Crypto, FileSystem } from "@modus.ts/node";

const file = await FileSystem.readFile("invoice.xml");
const tag = Crypto.Mac.hmac("SHA-256", key, "payload"); // Result<Uint8Array, CryptoError>
```

## Crypto

Start with `@modus.ts/crypto` for portable Web Crypto or `@modus.ts/crypto/Sync` for incremental hashing. Use `@modus.ts/node/Crypto` for X.509 or when you require OpenSSL. Its operations take Node-specific arguments and return synchronous results.

| Module | Contents |
| --- | --- |
| `Hash` | `digest` — SHA-1/2/3, MD5, RIPEMD-160 |
| `Mac` | `hmac`, `verify` (constant time) |
| `Kdf` | `hkdf`, `pbkdf2`, `scrypt` |
| `Cipher` | `aesCbc`, `tripleDesCbc`, `aead` (AES-GCM, ChaCha20-Poly1305; interoperable with `Sync.Aead`) |
| `Rsa` | PKCS#8 import, public JWK, PKCS#1/PSS sign + verify (SHA-1 or SHA-2), OAEP |
| `X509` | `parse`, `info`, `checkIssued`, `verifiedBy` |

SHA-1, MD5, 3DES and CBC are for interoperability with existing systems only.
Not covered: PKCS#12 parsing and RC2 (OpenSSL 3 legacy provider).
