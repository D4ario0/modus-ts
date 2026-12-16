# @modus.ts/browser

Browser capabilities for Modus. Nothing here opens a picker, requests permission or touches storage on import.

- `Crypto` is a compatibility alias. Import Web Crypto operations directly from `@modus.ts/crypto` in new code.
- `FileSystem` — read a `Blob`/`File` or a handle you already hold; `writeFile` commits on close and aborts on failure. Errors are `FileSystemError` with the DOMException name as `code`.
- `LocalStorage` — synchronous JSON storage keyed by Standard Schemas; storage is resolved lazily, so creating a store is safe during server rendering.

```ts
import { FileSystem, LocalStorage } from "@modus.ts/browser";

const text = await FileSystem.readTextFile(input.files![0]);
const prefs = LocalStorage.make({ theme: z.enum(["light", "dark"]) }, { prefix: "prefs:" });
prefs.set("theme", "dark"); // Result<void, ...>
```
