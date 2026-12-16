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
| [`modus.ts`](./pkgs/core) | Results, numbers, dates, Base64, Hex, Utf8, Json, streams, console helpers, concurrency, retries and caching. Runs on any modern JavaScript host and imports no Node built-ins. | [README](./pkgs/core/README.md) |
| [`@modus.ts/node`](./pkgs/@platform-node) | Node-only capabilities: file system, paths, native crypto, native X.509 and PKCS#12, terminal and file logging. | [README](./pkgs/@platform-node/README.md) |
| [`@modus.ts/browser`](./pkgs/@platform-browser) | Browser-only capabilities: reading and writing user-provided files, typed `localStorage`. | [README](./pkgs/@platform-browser/README.md) |
| [`@modus.ts/data-structures`](./pkgs/@data-structures) | Immutable maps, sets, typed tuples, asynchronous FIFO queues, priority queues, graphs and tries. | [README](./pkgs/@data-structures/README.md) |
| [`@modus.ts/crypto`](./pkgs/@crypto) | Web Crypto by default, plus synchronous primitives and incremental hashing via `/Sync`. | [README](./pkgs/@crypto/README.md) |
| [`@modus.ts/net`](./pkgs/@net) | Network values without I/O: IPv4 and IPv6 addresses and CIDR networks. | [README](./pkgs/@net/README.md) |
| [`@modus.ts/pki`](./pkgs/@pki) | X.509 certificates, PKCS#12 keystores, public and private key containers and DER, in pure TypeScript. | [README](./pkgs/@pki/README.md) |
| [`@modus.ts/i18n`](./pkgs/@i18n) | Message catalogs with named-tuple parameters, plurals, locale matching and Intl formatting. | [README](./pkgs/@i18n/README.md) |
| [`@modus.ts/http`](./pkgs/@http) | HTTP clients, bodies, status codes, cookies, URLs and query parameters. | [README](./pkgs/@http/README.md) |
| [`@modus.ts/encoding`](./pkgs/@encoding) | Base45, CSV, TOML, XML and YAML. | [README](./pkgs/@encoding/README.md) |
| [`@modus.ts/math`](./pkgs/@math) | Exact numerics: arbitrary-precision decimals, rationals, statistics and integer math. | [README](./pkgs/@math/README.md) |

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
packages use public `modus.ts` exports.

This is a pnpm workspace (`pkgs/*` and `website`).

```sh
pnpm install
pnpm test           # Vite+ in core, node --test in companion packages
pnpm -r typecheck   # tsc in every package
pnpm check:examples # type-check documentation snippets
pnpm check:exports  # import every package entry point
pnpm build:website  # check exports, then build the documentation site
```

Run the commands for one package with `pnpm --filter modus.ts test`. The documentation site has its
own instructions in [`website/README.md`](./website/README.md).

The source needs a Node version with native TypeScript type stripping, so it avoids enums and
parameter properties.

## Publishing

`pnpm publish:all` checks `sideEffects: false`, verifies that unused exports tree-shake
to empty bundles, then prints the release plan without publishing. Vite+ rejects dependency
cycles before running the graph. Packages run one at a time, including workspace peers,
so core precedes companion packages and persistence precedes HTTP. Review the plan
and package versions before running `MODUS_PUBLISH=1 pnpm publish:all` from a clean tree.
Individual commands such as `pnpm publish:core` use the same opt-in and skip dependencies.

## Credits

Modus builds on the work of these projects and their authors:

- [temporal-polyfill](https://github.com/fullcalendar/temporal-polyfill) by Adam Shaw. Vendored in core as `Temporal` (MIT, with `temporal-spec` under Apache-2.0).
- [Effect](https://github.com/Effect-TS/effect) by the Effect team. Effect inspired the Modus ecosystem. Across Modus, we’ve drawn on Effect’s API designs, studied its implementations and adapted code directly from its MIT-licensed source.
- [typescript-result](https://github.com/everweij/typescript-result) by Erik Verweij. `Result` and `AsyncResult` are adapted from it (MIT).
- [noble cryptography](https://paulmillr.com/noble/) by Paul Miller. `@modus.ts/crypto` uses `@noble/hashes`, `@noble/curves` and `@noble/ciphers` (MIT).
- [node-forge](https://github.com/digitalbazaar/forge) by Digital Bazaar. A reference for `@modus.ts/pki`.
- [LogTape](https://github.com/dahlia/logtape). A reference for the `Log` design.

License texts for adapted and vendored code are in each package's `NOTICE`.
