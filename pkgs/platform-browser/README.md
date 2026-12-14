# @modus-ts/platform-browser

Browser capabilities for [`modus-ts`](../modus): reading and writing files the user gave you, and typed,
schema-validated `localStorage`. Importing this package never opens a file picker, asks for
permission or touches storage. Everything happens inside the operation you call, so it is safe to
import during server-side rendering.

Expected failures come back as `Result` values with a typed error. See the
[`modus-ts` conventions](../modus/README.md#conventions).

## Install

```sh
pnpm add modus-ts @modus-ts/platform-browser
```

`modus-ts` is a peer dependency. For typed storage you also need a
[Standard Schema](https://standardschema.dev) library such as Zod, Valibot or ArkType.

## What is inside

| Export | What it gives you |
|---|---|
| `FileSystem` | Read a `Blob`, `File` or file handle. Write through a writable handle. |
| `LocalStorage` | `make(schemas)` gives a store whose keys are validated on write and on read |
| `Console`, `Crypto`, `Logger`, `LogLevel`, `FileSystemError` | The shared, host-neutral modules from `modus-ts/platform` |

Subpath imports work too: `@modus-ts/platform-browser/FileSystem` and `/LocalStorage`.

## Files

There are no paths in a browser. You read what the user gave you (a `File` from an
`<input type="file">`, a dropped `Blob`) or a handle your application obtained from the File System
Access API.

```ts
import { FileSystem } from "@modus-ts/platform-browser";

input.addEventListener("change", async () => {
  const file = input.files?.[0];
  if (!file) return;

  const text = await FileSystem.readTextFile(file);
  text.match({
    ok: render,
    err: showError, // FileSystemError, or Utf8.DecodeError for malformed UTF-8
  });
});
```

- `readFile` returns an independent copy of the bytes. `readTextFile` decodes strict UTF-8.
- `writeFile(handle, data)` needs a handle with `createWritable()`. It writes, then commits on
  close. If anything fails, the write is aborted so a half-written file is never committed.
- Both operations accept any object with the right shape (`ReadHandle`, `WriteHandle`), so you can
  pass a test double.

```ts
const [handle] = await window.showOpenFilePicker();
const saved = await FileSystem.writeFile(handle, "hello");
```

## Typed local storage

`LocalStorage.make` binds each key to a synchronous Standard Schema. A typo in a key, or a value of
the wrong type, is a compile error. Data that was valid when saved but is not any more (an older
version of the app wrote it) is an `Err`, not a surprise.

```ts
import { LocalStorage } from "@modus-ts/platform-browser";
import * as z from "zod";

const prefs = LocalStorage.make(
  {
    theme: z.enum(["light", "dark"]),
    zoom: z.number().positive(),
  },
  { prefix: "prefs:" },
);

prefs.set("theme", "dark");     // Ok(undefined)
prefs.set("zoom", -1);          // Err(SchemaError): nothing is written
prefs.get("theme");             // Ok("dark")
prefs.get("zoom");              // Ok(undefined): never saved
prefs.has("theme");             // Ok(true)
prefs.remove("theme");          // Ok(undefined)
```

How it behaves:

- **Missing is not an error.** `get` returns `Ok(undefined)` for a key that was never written.
- **Validate before writing.** `set` checks the value against the schema first, so an invalid
  value never replaces a good one.
- **Reads revalidate.** `get` re-parses the stored text and applies schema transforms. The stored
  JSON holds the original input, including fields a schema would strip.
- **`has` does not parse.** It only checks presence, so it reports a malformed entry as present.
- **Browser failures are values.** Quota errors and blocked storage come back as
  `LocalStorage.StorageError`, with the original exception in `cause`.
- **Lazy access.** `globalThis.localStorage` is read only when an operation runs.

Pass `{ storage }` to use something other than `localStorage`, such as `sessionStorage` or a fake
in tests. Anything with `getItem`, `setItem` and `removeItem` works.

Async schemas are not supported. A schema that returns a promise gives
`Schema.AsyncSchemaError`.
