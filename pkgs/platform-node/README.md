# @modus.ts/platform-node

Node-only capabilities for [`modus.ts`](../modus): files, paths, synchronous hashing and HMAC, and
terminal and file logging. Import it at the edge of a Node application. Code that has to run in
browsers and workers should depend on `modus.ts` alone.

Expected I/O failures come back as `Result` values with a typed error. A bug still throws.
See the [`modus.ts` conventions](../modus/README.md#conventions).

## Install

```sh
pnpm add modus.ts @modus.ts/platform-node
```

`modus.ts` is a peer dependency, so your application and this package share one copy.

## What is inside

| Export | What it gives you |
|---|---|
| `FileSystem` | Promise-based read, write, append, list, `stat` and `exists`, returning `Result` |
| `Path` | `node:path` re-exported unchanged, including `posix` and `win32` |
| `Crypto` | Everything in `modus.ts/crypto`, plus synchronous `digest`, `sha256Hex`, `hmac` and `timingSafeEqual` |
| `Logger` | Everything in `modus.ts/logger`, plus terminal color detection and `toFile` |
| `Console`, `LogLevel`, `FileSystemError` | Shared with the browser package |

Each one can also be imported on its own, for a narrower dependency:
`@modus.ts/platform-node/FileSystem`, `/Path`, `/Crypto` and `/Logger`.

## Files

Paths are strings or `file:` URLs. Every operation returns a `Promise<Result<…, FileSystemError>>`.
The error's `code` holds the Node error code (`"ENOENT"`, `"EACCES"`, …), so you can branch on it.

```ts
import { FileSystem, Path } from "@modus.ts/platform-node";

const path = Path.join("data", "invoice.xml");
const file = await FileSystem.readFile(path);

const status = file.match({
  ok: bytes => `Invoice: ${bytes.byteLength} bytes`,
  err: error => error.code === "ENOENT" ? "No invoice yet" : `Cannot read invoice: ${error.message}`,
});
```

- `readFile` returns bytes. `readTextFile` decodes strict UTF-8 and returns `Utf8.DecodeError` for
  malformed input instead of inserting replacement characters.
- `writeFile` replaces the file. Pass `{ exclusive: true }` to fail with `EEXIST` rather than overwrite,
  and `{ mode }` to set permissions on a new file.
- `appendFile` creates the file if it is missing. `makeDirectory` also creates missing parents.
- `exists` answers `Ok(false)` for a missing path. Permission errors stay errors, because
  "I cannot tell" is not "no".

```ts
const saved = await FileSystem.writeFile("report.txt", "ready", { exclusive: true });
const present = await FileSystem.exists("report.txt"); // Ok(true)
```

## Synchronous hashing and HMAC

`modus.ts/crypto` is built on Web Crypto, so its `Digest` and `Mac` are asynchronous. Node can compute
SHA-2 synchronously, which is handy in a hot path or a plain callback. `Crypto` here keeps all of
the shared functions and adds synchronous ones.

```ts
import { Crypto, FileSystem } from "@modus.ts/platform-node";

Crypto.sha256Hex("abc");
// Ok("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")

const file = await FileSystem.readFile("invoice.xml");
const fingerprint = file.andThen(Crypto.sha256Hex);

const key = Crypto.SecureRandom.randomBytes(32);
const tag = key.andThen(secret => Crypto.hmacHex("SHA-256", secret, "payload"));
```

Hashing and HMAC support `SHA-256`, `SHA-384` and `SHA-512`. An empty HMAC key is an error.
Only Node’s synchronous `Crypto.digest` and `Crypto.digestBase64` also accept `SHA-1` for legacy
formats that require it, such as XML-DSig/XAdES. Never use SHA-1 for collision resistance or
new designs. HMAC, key derivation and core `modus.ts/crypto` remain SHA-2 only.
When you compare two tags, use `Crypto.timingSafeEqual(a, b)`. It runs in constant time for
equal-length input and returns `false` at once for different lengths.

## Logging

`Logger` has the whole `modus.ts` logger API and two Node additions. `Logger.create` defaults to pretty
terminal output. It uses ANSI colors when stdout is a TTY and plain text when output is redirected.

`Logger.toFile` appends formatted entries to a file in batches. Await `close()` to flush the last
batch and to learn whether any write failed.

```ts
import { Logger } from "@modus.ts/platform-node";

const file = Logger.toFile(Logger.formatJson, "app.jsonl");
const log = Logger.create({ logger: Logger.combine(Logger.consolePretty(), file) });

log.info("ready", { port: 8080 });

(await file.close()).tapError(error => console.error(error.message)); // Logger.FileError
```

- The file opens on the first flush. Its parent directory must already exist.
- New files are created with mode `0o600` (owner only). Pass `{ mode }` to change that.
- After a failed batch, no later batches are written. The error is kept for `close()`.
- Formatters do not redact secrets. Log only fields you are willing to store.
