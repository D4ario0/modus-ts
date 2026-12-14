# Modus

A TypeScript standard library for the work most applications repeat: converting data, doing
arithmetic, handling dates, reading streams and talking to HTTP. Ordinary transformations return
plain values. Operations that can fail in an expected way return a
[`Result`](https://github.com/dmmulroy/better-result) with a typed error, so the failure shows up in
the signature instead of in a `try`/`catch`.

```ts
import { Num, Result, Url } from "modus";

const quantity = Result.gen(function* () {
  const url = yield* Url.parse("https://shop.example/cart?sku=TEE-01&qty=2");
  const count = yield* Num.parseInteger(url.searchParams.get("qty") ?? "1");
  return Result.ok(count);
});
// Result<number, Url.ParseError | Num.ParseError>
```

## Packages

| Package | Use it for | Docs |
|---|---|---|
| [`modus`](./pkgs/modus) | The library: encodings, numbers, dates, streams, HTTP, logging, crypto, concurrency, retries and caching. Runs on any modern JavaScript host and imports no Node built-ins. | [README](./pkgs/modus/README.md) |
| [`@modus/platform-node`](./pkgs/platform-node) | Node-only capabilities: file system, paths, synchronous SHA-2 and HMAC, terminal and file logging. | [README](./pkgs/platform-node/README.md) |
| [`@modus/platform-browser`](./pkgs/platform-browser) | Browser-only capabilities: reading and writing user-provided files, typed `localStorage`. | [README](./pkgs/platform-browser/README.md) |
| [`@modus/extras`](./pkgs/extras) | Specialized helpers for integer math, checksums, fixed-point numbers, casing, slugs, Base45, prefix search, priority queues and graphs. | [README](./pkgs/extras/README.md) |

The platform and extras packages declare `modus` as a peer dependency. Install the core package
next to whichever of them you use.

## Where to start

- New to the library? Read [the `modus` README](./pkgs/modus/README.md), starting with
  **Conventions**. They explain `Result`, `Panic` and the `v` parameter name, and every module follows them.
- Choosing a host? Import `modus` for code that must run anywhere, then add `@modus/platform-node`
  or `@modus/platform-browser` at the edge of your application.
- Looking for one function? The documentation site in [`website/`](./website) renders the API
  reference from the JSDoc in each package.

## Agent skill

[`skills/modus`](./skills/modus) teaches coding agents the Modus conventions (Results, tagged
errors, where to decide at the edge) and the main workflows for HTTP, data formats, dates, crypto
and concurrency.

```sh
npx skills add D4ario0/modus-ts                 # Claude Code, Cursor, Codex and other agents
```

In Claude Code you can also install it as a plugin:

```
/plugin marketplace add D4ario0/modus-ts
/plugin install modus@modus
```

## Working in this repository

When adding a module, check whether a lower-level Modus module already handles
part of the work. For example, `Semaphore` uses `Deferred` to complete waiting
requests, and `Graph` uses `PriorityQueue` to choose the next vertex. Inside core,
import the source module directly to avoid cycles through the root index. Companion
packages use public `modus` exports.

This is a pnpm workspace (`pkgs/*` and `website`).

```sh
pnpm install
pnpm -r test        # node --test in every package
pnpm -r typecheck   # tsc in every package
```

Run the commands for one package with `pnpm --filter modus test`. The documentation site has its
own instructions in [`website/README.md`](./website/README.md).

The source needs a Node version with native TypeScript type stripping, so it avoids enums and
parameter properties.
