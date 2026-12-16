# Platform packages and extras

Pick the host once, at the application boundary. Shared code imports only `modus`.

| Import | Gives you |
|---|---|
| `modus/platform` | `Console`, the `FileSystem` interface and `FileSystemError`. No Node built-ins. |
| `@modus.ts/node` | Node `FileSystem` and `Path`, synchronous SHA-2/HMAC, terminal and file logging |
| `@modus.ts/browser` | Reading/writing user-provided files, typed `localStorage` |

Install the core next to them: `pnpm add modus @modus.ts/node` (`modus` is a peer dependency).

## @modus.ts/node

Exports `FileSystem`, `Path` (`node:path` unchanged), `Crypto`, `Console`,
`FileSystemError`. Narrow subpaths: `@modus.ts/node/FileSystem`, `/Path`, `/Crypto`. `@modus.ts/node/Logger` adds terminal and file sinks for `modus.ts/Log`.

Every file operation returns `Promise<Result<…, FileSystemError>>`. Paths are strings or `file:` URLs.
`error.code` holds the Node code (`"ENOENT"`, `"EACCES"`, `"EEXIST"`…), so branch on it.

```ts
import { FileSystem, Path } from "@modus.ts/node";

const file = await FileSystem.readFile(Path.join("data", "invoice.xml"));
const status = file.match({
  ok: bytes => `Invoice: ${bytes.byteLength} bytes`,
  err: error => (error.code === "ENOENT" ? "No invoice yet" : `Cannot read invoice: ${error.message}`),
});
```

- `readFile` → bytes. `readTextFile` → strict UTF-8 text (`Utf8.DecodeError` on malformed input).
- `writeFile(path, data, { exclusive: true })` fails with `EEXIST` instead of overwriting; `{ mode }` sets permissions on new files.
- `appendFile` creates missing files; `makeDirectory` creates missing parents.
- `exists` → `Ok(false)` for a missing path, but permission errors stay `Err` ("can't tell" is not "no").
- Also `readDirectory` and `stat`.

Use `@modus.ts/crypto` for portable Web Crypto. Node’s `Crypto` is a separate OpenSSL adapter, and `Pki` adds native X.509 and PKCS#12 on top of `@modus.ts/pki`. Its hash operations return synchronous results.

```ts
import { Hash } from "@modus.ts/node/Crypto";

const fingerprint = Hash.digest("SHA-256", "invoice");
```

## @modus.ts/browser

Exports `FileSystem` and `LocalStorage`. Importing it never opens pickers or touches storage, so it is SSR-safe. Import Web Crypto from `@modus.ts/crypto`.

- `FileSystem.readFile(fileOrBlobOrHandle)` / `readTextFile` read a `File` from an `<input>`, a dropped `Blob`, or a File System Access handle. There are no paths.
- `FileSystem.writeFile(handle, data)` writes through a handle with `createWritable()` and aborts on failure so a half-written file is never committed. Handles are structural (`ReadHandle`, `WriteHandle`), so tests can pass doubles.
- `LocalStorage.make({ key: schema, ... })` binds each key to a synchronous Standard Schema. Unknown keys and wrong value types are compile errors; stored data that no longer matches the schema is an `Err`.

## @modus/extras

Subpath imports only. Same conventions as the core.

| Import | Use for |
|---|---|
| `@modus/extras/Math` (import as `IntegerMath`) | `factorial`, `binomial`, `extendedGcd`, `modInverse`, `modPow`, `primeFactors`, `isPrime`, `largestRemainderShares` (fair integer allocation) |
| `@modus/extras/Checksum` | `moduloComplement` for check-digit schemes |
| `@modus/extras/FixedPoint` | `parseFixed("1.20", 2)` → `Ok(120)`, `formatFixed(120, 2)` → `Ok("1.20")` |
| `@modus/extras/Case` | `kebabCase`, identifier case conversions, `words`, `slugify`, `isSlug` |
| `@modus.ts/encoding/Base45` | RFC 9285 encoding for QR codes. Uppercase, case-sensitive, contains a space (don't trim) |
| `@modus.ts/data-structures/PriorityQueue` | Stable immutable min-heap: `from(items, compare)`, `insert`, `pop()` → `[item, rest]` or `undefined` |
| `@modus.ts/data-structures/Graph` | Immutable directed/undirected weighted graphs: `addEdge` (Result), `shortestPath`, `topologicalSort`, `bfs`, `dfs`. Inspect `GraphError.code` |
| `@modus.ts/data-structures/Trie` | Immutable prefix tree: `insert`, `get`, `has`, `longestPrefixOf`, `keysWithPrefix` (routing, autocomplete) |

Basic casing like `Str.capitalize` and `Str.toLowerCase` stays in the core. Import `Math` as
`IntegerMath` so the global `Math` remains available.
