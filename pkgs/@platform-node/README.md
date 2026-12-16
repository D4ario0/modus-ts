# @modus.ts/node

Node capabilities for Modus: `Crypto` and `Pki` on `node:crypto`, `FileSystem` and `Path`. An optional `Logger` entry (`@modus.ts/node/Logger`) adds terminal and file sinks for `modus.ts/Log`.

> **Cloudflare Workers compatibility**
> Workers' [Node.js compatibility layer](https://developers.cloudflare.com/workers/runtime-apis/nodejs/crypto/) can expose `node:crypto` before it supports every Node API or algorithm. Check support for the operation you need. For portable synchronous code, import `@modus.ts/crypto/Sync` directly.

```ts
import { Crypto, FileSystem } from "@modus.ts/node";

const file = await FileSystem.readFile("invoice.xml");
const tag = Crypto.Mac.hmac("SHA-256", key, "payload"); // Result<Uint8Array, CryptoError>
```

## Crypto

Start with `@modus.ts/crypto` for portable Web Crypto. Use `@modus.ts/node/Crypto` for Node key objects and native crypto operations. Fallible operations return a synchronous `Result`.

| Module | Contents |
| --- | --- |
| `Hash` | `digest` — SHA-1/2/3, MD5, RIPEMD-160 |
| `Mac` | `hmac`, `verify` (constant time) |
| `Kdf` | `hkdf`, `pbkdf2`, `scrypt` |
| `Cipher` | `aesCbc`, `aead` (AES-GCM, ChaCha20-Poly1305; interoperable with `Sync.Aead`) |
| `Rsa` | PKCS#8 import, public JWK, PKCS#1/PSS sign + verify (SHA-1 or SHA-2), OAEP |

SHA-1, MD5 and CBC are for interoperability with existing systems only.

## Pki

`@modus.ts/node/Pki` reads certificates and PKCS#12 keystores with native acceleration. It needs `@modus.ts/pki` installed. Import `@modus.ts/pki` directly for the portable version without Node built-ins.

| Module | Contents |
| --- | --- |
| `Pkcs12` | `parse(bytes, password)` authenticates a PFX and opens AES-CBC, 3DES-CBC and RC2-CBC bags; `identity` and `selectIdentity` pick an RSA signer |
| `X509` | `parse`, `info`, `checkIssued`, `verifiedBy` on `node:crypto.X509Certificate` |

### Native support and fallbacks

The adapter can use native APIs or share TypeScript code with `@modus.ts/pki`. Fallbacks are specific to each operation. There is no automatic retry through the TypeScript reader when a native call fails. A wrong password, failed integrity check or invalid key remains an error.

| Task | What runs |
| --- | --- |
| Read certificate fields across runtimes | Import `X509.parse` from `@modus.ts/pki` for the TypeScript reader. |
| Work with a native certificate | `X509.parse` from `@modus.ts/node/Pki` requires `node:crypto.X509Certificate` and returns that native type. |
| Read all PKCS#12 bags and attributes | `Pkcs12.parse` from `@modus.ts/node/Pki` uses the shared TypeScript reader with native PBKDF2 and AES decryption. It uses portable RC2, and native 3DES when the runtime advertises it. It works without `crypto.parsePKCS12` when those primitives are available. |
| Read PKCS#12 files without Node APIs | Import `Pkcs12.parse` from `@modus.ts/pki`. This reader supports AES, 3DES, RC2-40 and RC2-128. |

[Node's `crypto.parsePKCS12`](https://nodejs.org/api/crypto.html#cryptoparsepkcs12bundle-options) became available in Node 26.10.0. It selects the first private key. `Pkcs12.parse` keeps the shared reader even on newer Node versions so callers receive every key and certificate bag, including `friendlyName` and `localKeyId` when present.

### Selecting an RSA signer

```ts
import { Pkcs12 } from "@modus.ts/node/Pki";

const now = Date.now() / 1000;
const uploaded = Pkcs12.identity(file, password, now);
const provisioned = Pkcs12.identity(knownSingleKeyFile, password, now, { trustedSingleKey: true });
```

Use the default for uploads. It inspects all bags and bounds derivation work. For a trusted file provisioned with exactly one private key and known derivation costs, `trustedSingleKey` enables native parsing when available. The native path checks file size, MAC presence and outer iteration count. Node handles the inner derivations without Modus's aggregate work limit. Never derive this option from upload metadata.

When the runtime lacks `parsePKCS12`, the adapter uses its shared reader. Native failures are returned directly. Both paths require a SHA-1 or SHA-256 MAC, match the RSA public components, check document-signing KeyUsage and certificate dates, and reject ambiguous matches. They do not verify chain trust or revocation.

If you already have bags, use `Pkcs12.selectIdentity(contents, now)`. Clear the returned `privateKeyPkcs8` bytes after importing the key.

For RC2 files use `parse` or the default `identity` path. The optional `trustedSingleKey` path delegates to Node when available, where RC2 support depends on the OpenSSL provider. Native failures do not trigger a retry.

## Logging

`@modus.ts/node/Logger` adds terminal and file sinks for `modus.ts/Log`.

```ts
import { Logger } from "modus.ts/Log";
import { terminal, toFile } from "@modus.ts/node/Logger";

const file = toFile("app.jsonl").getOrThrow(); // InvalidWindow only for a bad batchWindow
Logger.make({ sinks: [terminal(), file] }).info("ready");
const result = await file.close();
```

`toFile` appends UTF-8 lines in batches. It writes JSON lines by default and creates the file with owner-only permissions. Await `close()` to drain pending writes and check for a `FileError`. `toFile` returns a `Result` because `batchWindow` is checked.
