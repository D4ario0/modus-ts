---
name: modus
description: Write, review and refactor TypeScript that uses Modus (the `modus` package and `@modus/platform-node`, `@modus/platform-browser`, `@modus/extras`), a standard library where expected failures are typed `Result` values instead of exceptions. Use this skill whenever code imports from `modus` or `@modus/*`, a package.json lists them, or the user asks to parse, validate, fetch, encode, hash, schedule or date-handle data "with Modus", even if they only name a module such as `Result.gen`, `HttpClient`, `Json.decode`, `Csv`, `Xml`, `Duration` or `TaggedError`. Also use it when migrating try/catch, fetch, Zod parsing, date-fns or lodash code onto Modus.
---

# Modus

Modus is a TypeScript standard library for data conversion, arithmetic, dates, streams, HTTP,
crypto, concurrency and logging. Its defining rule: **ordinary transformations return plain values,
and expected failures return `Result<T, E>` with a typed, tagged error.** A `throw` means a bug.

Code written against Modus is easiest to read and review when it follows that rule consistently,
so most of this skill is about the conventions. For any specific function, look up its real
signature instead of guessing (see "Looking things up").

## Before writing code

1. Check `package.json` for `modus` and which companions are installed. Pick imports to match:
   - `modus`: runs on any JavaScript host, imports no Node built-ins.
   - `@modus.ts/node` provides files (`FileSystem`), `Path`, native crypto, native X.509 and PKCS#12 (`@modus.ts/node/Pki`), and optional logging.
   - `@modus/platform-browser`: reading/writing user-provided files, typed `LocalStorage`.
   - `@modus/extras`: integer math, checksums, fixed-point, casing/slugs. Subpath imports only, e.g. `import * as Case from "@modus/extras/Case"`.
   Companions have `modus` as a peer dependency, so install `modus` alongside them.
2. If validating data, see which Standard Schema library the project uses (Zod, Valibot, ArkType). Modus accepts any of them and ships none.
3. Keep shared code on `modus` and only touch platform packages at the edge of the application.

## Looking things up

Don't invent function names or options. In order of preference:

- The installed source: `node_modules/modus/src/` (and `node_modules/@modus/*/src/`) is TypeScript with JSDoc on every export. Grep for the module, e.g. `node_modules/@modus.ts/http/src/HttpClient.ts`.
- The docs site, which has Markdown for agents: `https://d4ario0.github.io/modus-ts/llms.txt` lists every page, and each API page is at `https://d4ario0.github.io/modus-ts/api/<module>.md` (lowercase, e.g. `api/httpclient.md`).
- The reference files in this skill (listed at the end) for the main workflows.

## Conventions

- **Plain in, plain out.** Transformations that cannot fail return a value. A lookup that misses returns `undefined` (`Url.UrlParams.get`, `CookieJar.get`, `Arr.firstBy`), not a Result.
- **Expected failures are `Result<T, E>`.** `E` is a tagged error owned by the module (`Num.ParseError`, `Url.ParseError`, `Json.JsonError`, `Csv.CsvError`, `HttpStatus.NotFoundError`, `CryptoError`…). Each has a `message` and a namespaced `_tag` such as `"Num.ParseError"` or `"HttpStatus.NotFoundError"` (`Schema`'s errors are plain `"SchemaError"` / `"AsyncSchemaError"`). Match on the exact tag string.
- **`v` is the value.** The value being transformed is the first parameter. Modules are namespaces: `Base64.encode(v)`, `Str.trim(v)`, `Num.parseInteger(v)`.
- **A throw is a defect.** A callback or schema that throws becomes a `Panic` with the original error as `cause`. Catch it once at the application edge with `isPanic`; don't wrap Modus calls in `try/catch`.
- **Fallible streams end at the first `Err`.** They are `Iterable<Result<T, E>>` or `AsyncIterable<Result<T, E>>`.
- **Inputs are never mutated.** Arrays, records, maps, sets and dates come back as new values. Only `Queue`, `Semaphore`, `Deferred` and `Cache` hold shared state.

## Composing Results

Use `Result.gen` for any sequence of two or more fallible steps. `yield*` unwraps an `Ok` and stops
at the first `Err`; TypeScript infers the error type as the union of everything yielded.

```ts
import { Num, Result, TaggedError } from "modus.ts";
import { Url } from "@modus.ts/http";

class SeatLimit extends TaggedError("SeatLimit")<{ seats: number; message: string }> {}

const readSeats = (link: string) =>
  Result.gen(function* () {
    const url = yield* Url.parse(link);                         // fallible: yield*
    const raw = Url.UrlParams.get(url.searchParams, "seats") ?? "1"; // plain: call directly
    const seats = yield* Num.parseInteger(raw);
    if (seats > 50) yield* new SeatLimit({ seats, message: "Up to 50 seats" }); // yield your own error
    return Result.ok(seats);                                     // always return a Result
  });
// Result<number, Url.ParseError | Num.ParseError | SeatLimit>
```

Rules that trip people up:

- Return `Result.ok(value)` or `Result.err(error)` from the generator. Returning a bare value raises a `Panic`.
- For async steps, use `Result.gen(async function* () { … })` and write `yield* Result.await(step())`, never `yield* await step()`. `await` the whole `Result.gen`.
- When a function's whole body is one `Result.gen`, write `Result.fn("name")(function* (a: string) { … })`. It infers parameters and error types, sets the function's `name`, and exposes it as `this.name`. Use a `function*`, not an arrow. Use `async function*` for an `AsyncResult`.
- Don't `yield*` plain values, and don't wrap plain functions in `Result.ok` just to yield them.
- For a single step, `.map`, `.andThen`, `.mapError` and `.unwrapOr(default)` are fine. Switch to `Result.gen` once there's nesting.
- Define domain errors with `class X extends TaggedError("X")<{ message: string; … }> {}`. To collapse a union for callers, use `.mapError(cause => new ImportFailed({ cause, message }))` and keep the original as `cause`.
- `Result.gen` closes the generator on early exit, so `finally`, `using` and `await using` cleanup still run.

## Handling Results at the edge

Return Results from library and domain code. Decide what an error *means* (HTTP status, message,
retry, log) only where the application responds: a route handler, CLI command or UI event.

```ts
const respond = (body: string) =>
  readSignup(body).match({
    ok: signup => Response.json(signup, { status: 201 }),
    err: error => error.match({            // exhaustive over the error union
      "Json.JsonError": () => Response.json({ message: "Body must be JSON" }, { status: 400 }),
      SchemaError: e => Response.json({ message: e.message }, { status: 422 }),
      AsyncSchemaError: () => new Response(null, { status: 500 }),
    }),
  });
```

- `result.status === "ok" | "error"` narrows in an `if`. Guards: `result.isOk()`, `result.isErr()` (method) or `Result.isOk`, `Result.isError` (static).
- Prefer `match` when both branches produce a value; use a guard for an early return.
- `error.match({...})` / `matchError` is exhaustive by `_tag`, so the compiler flags a newly added error. Use `matchErrorPartial` with a fallback when only some tags matter.
- Avoid `.unwrap()` outside tests and examples: it turns an expected failure into a crash.
- Match handlers must not throw. Compose fallible work first, then match the final outcome.

## Choosing a module

| Need | Use |
|---|---|
| Parse numbers, rounding, sums and averages | `Num` (`parse`, `parseInteger`, `sum`, `averageBy`) |
| Exact decimals, fractions, big integers | `BigDecimal`, `Rational`, `BigInt` |
| Strings, Unicode casing, truncation, lines | `Str` |
| Arrays, records and equality | `Arr`, `Obj`, `Equal` |
| Data structures (`@modus.ts/data-structures`) | `Map`, `Set`, `Tuple`, `NamedTuple`, `Queue`, `PriorityQueue`, `Graph`, `Trie` |
| Bytes and encodings | `Bytes`, `Utf8`, `Hex`, `Base64` |
| JSON / TOML / YAML / CSV / XML | `Json`, `Toml`, `Yaml` (subpath), `Csv`, `Xml`. See `references/data.md` |
| Validate unknown data | `Schema.parse` / `Schema.parseAsync`, or `Json.decode(schema, text)` |
| Chunked bytes, lines, async iteration | `TextStream`, `AsyncIter`, `Iter`. See `references/data.md` |
| HTTP requests, bodies, status, cookies, URLs | `HttpClient`, `HttpBody`, `HttpStatus`, `Cookies`, `Url`, `Url.UrlParams`. See `references/http.md` |
| Dates, times, zones, durations | `Date`, `Time`, `DateTime`, `Instant`, `Duration`. See `references/dates.md` |
| Hashing, HMAC, encryption, signatures, passwords | `@modus.ts/crypto` exports `Hash`, `Mac`, `Aead`, `Signature`, `Password`, `Kdf`, `SecureRandom`. See `references/crypto.md` |
| IP addresses and CIDR ranges | `@modus.ts/net` exports `Ip` (`parse`, `format`, `parseNetwork`, `contains`) and `NetError`. No DNS or sockets |
| Certificates, PKCS#12 keystores, DER | `@modus.ts/pki` exports `X509`, `Csr`, `Cms`, `Tsp`, `Chain`, `Crl`, `Ocsp`, `Pkcs12`, `Key`, `Der`. See `references/crypto.md` |
| Concurrency limits, retries, caching | `Semaphore`, `Deferred`, `Schedule`, `Cache`. See `references/collections-concurrency.md` |
| Console | `Console` |
| Logging | `Log` (`modus.ts/Log`): `Logger`, `LogLevel`, `LogRecord`, `Sink`, `Filter`, `Formatter` |
| Keep secrets out of logs and JSON | `Redacted` (`make`, `value`, `wipe`, `equals`). See `references/collections-concurrency.md` |
| Composition | `pipe(value, …steps)`, `flow(…steps)` |
| Files, paths, localStorage, extras | `references/platforms-extras.md` |

## Import gotchas

- `Date`, `Map` and `Set` shadow JavaScript globals. Alias them when you need both: `import { Map as Maps, Set as Sets } from "@modus.ts/data-structures"`. `Map`/`Set` constructors return fluent wrappers, so native `instanceof Map` fails; call `.toMap()` / `.toSet()` for a native copy.
- `Yaml` is not in the root export because it needs the optional `yaml` peer: `import * as Yaml from "modus/encoding/Yaml"`.
- Subpaths exist for a smaller dependency graph: `modus/result`, `modus/str`, `modus/num`, `@modus.ts/http`, `@modus.ts/http/HttpClient`, `@modus.ts/crypto/Sync`, `modus/duration`, … Check `node_modules/modus/package.json` `exports` before inventing one.
- Platform code goes through `modus/platform`, `@modus/platform-node` or `@modus/platform-browser`, not Node built-ins sprinkled in shared modules.

## Migrating existing code

| Before | With Modus |
|---|---|
| `try { JSON.parse(s) } catch {}` | `Json.parse(s)` → `Result<unknown, Json.JsonError>`, or `Json.decode(schema, s)` |
| `schema.parse(x)` that throws | `Schema.parse(schema, x)` |
| `Number(x)` / `parseInt` + `isNaN` check | `Num.parseInteger(x)` / `Num.parse(x)` |
| `fetch` + `res.ok` check + `res.json()` | `HttpClient.fetch(url, { output: Schema, timeoutMs })` |
| `new URL(s)` in try/catch | `Url.parse(s)` |
| `new Date(...)` arithmetic, date-fns | `Date`/`DateTime`/`Instant`/`Duration` (Temporal-based) |
| Hand-rolled retry loops | `Schedule.retry(Schedule.exponential(ms, { retries }), op)` |
| Throwing custom `Error` subclasses for expected cases | `TaggedError` classes yielded in `Result.gen` |

Keep the throw-on-bug behavior: don't convert genuine programming errors into Results.

## Reference files

Read the one that matches the task; each is short.

- `references/http.md`: `HttpClient.fetch` options and `as` modes, status errors, named routes, `HttpBody`, cookies, query params.
- `references/data.md`: Json/Toml/Yaml/Csv/Xml, `Schema`, and streaming with `TextStream`, `AsyncIter`, `Iter`.
- `references/dates.md`: Temporal-backed dates, time zones, DST, `Duration`.
- `references/crypto.md`: choosing a crypto module, encryption, signatures, passwords, keys.
- `references/collections-concurrency.md`: `Arr`/`Obj`/`Map`/`Set`/`Equal`, `pipe`/`flow`, `Queue`, `Semaphore`, `Deferred`, `Schedule`, `Cache`, `Logger`.
- `references/platforms-extras.md`: `@modus/platform-node`, `@modus/platform-browser`, `@modus/extras`.
