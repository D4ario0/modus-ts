# Modus

A TypeScript standard library for the work most applications repeat: converting data, doing
arithmetic, handling dates, reading streams and talking to HTTP. Ordinary transformations return
plain values. Operations that can fail in an expected way return a
[`Result`](./pkgs/core/README.md) with a typed error, so the failure shows up in
the signature instead of in a `try`/`catch`.

```ts
import { Num, Result } from "modus.ts";
import { Url } from "@modus.ts/http";

const quantity = Result.gen(function* () {
  const url = yield* Url.parse("https://shop.example/cart?sku=TEE-01&qty=2");
  const count = yield* Num.parseInteger(url.searchParams.get("qty") ?? "1");
  return count;
});
// Result<number, Url.ParseError | Num.ParseError>
```

## Packages

| Package | Use it for | Docs |
|---|---|---|
| [`modus.ts`](./pkgs/core) | Results, numbers, dates, streams, console helpers, concurrency, retries and caching. Runs on any modern JavaScript host and imports no Node built-ins. | [README](./pkgs/core/README.md) |
| [`@modus/platform-node`](./pkgs/platform-node) | Node-only capabilities: file system, paths, synchronous SHA-2 and HMAC, terminal and file logging. | [README](./pkgs/platform-node/README.md) |
| [`@modus/platform-browser`](./pkgs/platform-browser) | Browser-only capabilities: reading and writing user-provided files, typed `localStorage`. | [README](./pkgs/platform-browser/README.md) |
| [`@modus.ts/data-structures`](./pkgs/@data-structures) | Immutable maps, sets, typed tuples, asynchronous FIFO queues, priority queues, graphs and tries. | [README](./pkgs/@data-structures/README.md) |
| [`@modus.ts/crypto`](./pkgs/@crypto) | Web Crypto by default, plus synchronous primitives and incremental hashing via `/Sync`. | [README](./pkgs/@crypto/README.md) |
| [`@modus.ts/log`](./pkgs/@log) | Structured logging, filters and batching. | [README](./pkgs/@log/README.md) |
| [`@modus.ts/i18n`](./pkgs/@i18n) | Message catalogs with named-tuple parameters, plurals, locale matching and Intl formatting. | [README](./pkgs/@i18n/README.md) |
| [`@modus.ts/http`](./pkgs/@http) | HTTP clients, bodies, status codes, cookies, URLs and query parameters. | [README](./pkgs/@http/README.md) |
| [`@modus.ts/encoding`](./pkgs/@encoding) | Base45, Base64, Hex, UTF-8, CSV, JSON, TOML, XML and YAML. | [README](./pkgs/@encoding/README.md) |
| [`@modus/extras`](./pkgs/extras) | Specialized helpers for integer math, checksums, fixed-point numbers, casing and slugs. | [README](./pkgs/extras/README.md) |

During migration, `@modus.ts/http` and `@modus.ts/encoding` use `modus.ts` 0.2 from `pkgs/core`.
Packages that still require 0.1 use the private `@modus.ts/legacy` workspace
through a development alias. Migrate each package by switching its development
dependency to `"modus.ts": "workspace:*"` and its peer to `"modus.ts": "workspace:^"`
when its code and tests are ready.

## Where to start

- Read [the core README](./pkgs/core/README.md) for Result handling and examples.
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
