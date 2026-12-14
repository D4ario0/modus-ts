# modus

A TypeScript standard library for data conversion, arithmetic, dates, streams and HTTP.

Ordinary transformations return plain values. Operations that can fail in an expected way return a
[`Result`](#result-runtime) whose error type names every failure, so the
signature tells you what to handle and nothing is hidden in a `throw`.

- **Runs anywhere.** The package and its shared modules import no Node built-ins and need no polyfill.
  Add a host at the edge with [`@modus.ts/platform-node`](../platform-node) or
  [`@modus.ts/platform-browser`](../platform-browser).
- **Import what you use.** Take a module from the root (`import { Str } from "modus.ts"`) or by subpath
  (`modus.ts/str`) for a smaller dependency.
- **Typed from end to end.** Errors, schemas and discriminated unions keep their types through
  every helper.

## Install

```sh
pnpm add modus.ts
```

`Yaml` needs the optional peer dependency `yaml`. To validate data, bring any
[Standard Schema](https://standardschema.dev) library (Zod, Valibot, ArkType).

## Result runtime

Import `{ Result, TaggedError, Panic, isPanic }` from `modus.ts` or `modus.ts/result`. Both expose the
same [better-result](https://github.com/dmmulroy/better-result) runtime. No setup is required.

```ts
import { Result } from "modus.ts/result";

const double = (n: Result<number, string>) => n.map(value => value * 2);
double(Result.ok(3)).unwrapOr(0); // 6
double(Result.err("missing")).unwrapOr(0); // 0
```

Use `unwrapOr` when a default makes sense. Use `match` when you need the error. The
[Result reference](../../website/src/content/docs/api/result.md) covers both branches,
async operations, and when the runtime throws a `Panic`.

## A first program

Fallible steps compose with `Result.gen`. The first error stops the workflow, and the return type
collects every failure that can happen along the way.

```ts
import { Num, Result, Url, UrlParams } from "modus.ts";

const readQuantity = (link: string) =>
  Result.gen(function* () {
    const url = yield* Url.parse(link);                       // can fail: Url.ParseError
    const qty = UrlParams.get(url.searchParams, "qty") ?? "1"; // cannot fail: called directly
    const count = yield* Num.parseInteger(qty);               // can fail: Num.ParseError
    return Result.ok(count);
  });

const quantity = readQuantity("https://shop.example/cart?sku=TEE-01&qty=2");
// Result<number, Url.ParseError | Num.ParseError>

quantity.match({
  ok: count => console.log(count), // 2
  err: error => console.error(error.message),
});
```

Keep decisions about display, logging and HTTP status at the application edge. Inside, return the
`Result` and let the caller choose.

For promises of Results, use `Result.await` inside an async generator:

```ts
import { Base64, Mac, Result } from "modus.ts";

const signed = await Result.gen(async function* () {
  const key = yield* Result.await(Mac.generateKey());
  const tag = yield* Result.await(Mac.sign("quantity=42", key));
  return Result.ok(Base64.encodeUrl(tag));
});
```

## Conventions

Every module follows these rules, so once you know one you know them all.

- **Plain in, plain out.** Transformations that cannot fail return a value. A lookup that finds
  nothing returns `undefined`.
- **Expected failures are `Result<T, E>`.** `E` is a tagged error that the module owns, such as
  `Xml.ParseError`. Narrow it by `_tag`, or match it at the edge.
- **`v` is the value.** The thing being transformed is the first parameter, named `v`, so calls read
  as `Base64.encode(v)`. Modules are namespaces.
- **A throw is a bug.** A callback or schema that throws becomes a `Panic` carrying the original
  error as `cause`. Catch it once at the edge of your application with `isPanic`.
- **Fallible streams stop at the first error.** They are `Iterable<Result<T, E>>` or
  `AsyncIterable<Result<T, E>>`, and they end after the first `Err`.
- **Transformations preserve inputs.** Arrays, records and dates are returned as new values. Queues, semaphores, deferred results and caches maintain shared state.

## Modules

| Area | Modules | What they do |
|---|---|---|
| Errors | `Result`, `TaggedError`, `Panic`, `isPanic` | The result type, module error base class and defect type |
| Validation | `Schema` | Validate with any Standard Schema: `parse`, `parseAsync` |
| Bytes and text | `Bytes`, `Utf8`, `Hex`, `Base64` | Byte utilities, strict UTF-8, hexadecimal, standard and URL-safe Base64 |
| Data formats | `Json`, `Toml`, `Yaml`, `Csv`, `Xml` | Parse and stringify. `Json`, `Toml` and `Yaml` also `decode(schema, text)`. |
| Composition | `pipe`, `flow` | Apply steps immediately or build a reusable function |
| Concurrency | `Queue`, `Semaphore`, `Deferred` | FIFO delivery, backpressure, concurrency limits and shared completion |
| Retries and caching | `Schedule`, `Cache` | Retry delays, duplicate load suppression, expiration and LRU eviction |
| Collections | `Arr`, `Tuple`, `Obj`, `Map`, `Set`, `Equal` | Immutable updates, grouping, ordering, set algebra and structural equality |
| Strings | `Str` | String utilities, Unicode casing and truncation |
| Numbers | `Num`, `BigInt`, `BigDecimal`, `Rational` | Arithmetic, parsing and checked aggregates, then exact integers, decimals and fractions |
| Logic | `Bool` | Boolean logic, lazy matching, ordering and iterable predicates |
| Dates and times | `Date`, `Time`, `DateTime`, `Instant`, `Duration` | Fixed durations, calendar dates, clock times, local date-times and time zone conversion |
| Streams | `Iter`, `AsyncIter`, `TextStream` | Result-aware iterable helpers, and chunked bytes to text to lines |
| HTTP | `HttpClient`, `HttpBody`, `HttpStatus`, `Cookies`, `Url`, `UrlParams` | Fetch with typed failures, body readers, status constants and errors, cookies, URLs and query parameters |
| Crypto | `Digest`, `Mac`, `SecureRandom`, `Aead`, `Signature`, `Password`, `Kdf` | Hashing (SHA-2, plus `Digest.sha1` for legacy formats), authentication, randomness, encryption, signatures (Ed25519, ECDSA, RSA-PSS, RSASSA-PKCS1-v1_5) and key derivation |
| Keys and providers | `KeyAgreement`, `KeyFormat`, `KeyWrap`, `Cipher`, `WebCrypto`, `CryptoError` | Shared secrets, key conversion and wrapping, protocol ciphers, providers and errors |
| Random | `Random` | Sample numbers, booleans and collections. `Random.withSeed("demo")` repeats draws. |
| Logging | `Console`, `Logger`, `LogLevel` | Scoped console groups and timers, structured logging with levels and batching |

`Yaml` is imported by subpath, because it needs the optional `yaml` peer dependency:
`import * as Yaml from "modus.ts/encoding/Yaml"`.

## Composition

Use `pipe` to process a value immediately and `flow` to define a reusable function.
Both are available from `modus.ts` and `modus.ts/function`.

```ts
import { Arr, Num, flow, pipe } from "modus.ts";

const parseQuantity = flow((text: string) => text.trim(), Num.parseInteger);

const total = pipe(
  [" 12", "3", "0"],
  cells => Arr.traverse(cells, parseQuantity),
  result => result.map(Num.sum),
);
// Ok(15)
```

The first function in `flow` can take multiple arguments. Each subsequent step receives the
previous return value unchanged. Use `.map` or `.andThen` to work inside a Result. Promises
pass through without awaiting. Both helpers support up to ten functions with inferred types.

## Collections

Import `Arr` and `Obj` from `modus.ts`, or `modus.ts/array` and `modus.ts/obj` directly. Helpers accept
readonly dense arrays and never change their input.

```ts
import { Arr, Num, Obj } from "modus.ts";

const rows = [{ id: "a", score: 2 }, { id: "b", score: 5 }];

const best = Arr.firstBy(rows, [row => row.score, "desc"]); // { id: "b", score: 5 }
const byId = Arr.indexBy(rows, row => row.id);              // { a: …, b: … }
const mean = Num.averageBy(rows, row => row.score);         // Ok(3.5)
const defaults = Obj.fromKeys(["active", "archived"], () => false);
```

When importing quantities, use `filterMap` if you can discard invalid entries.
Use `partitionMap` to report each rejected row. Both call the parser once per item.
Use `Arr.traverse` when every value is required. It returns `Ok(values)` in input order
or stops at the first `Err` without parsing later items.

```ts
const quantities = ["42", "invalid", "0", "abc"];
Arr.filterMap(quantities, Num.parseInteger); // [42, 0]

const [values, failures] = Arr.partitionMap(quantities, (text, index) =>
  Num.parseInteger(text).mapError(error => ({ row: index + 1, error })),
);
// values contains [42, 0]. Failures identify rows 2 and 4.
```

`Iter.filterMap` and `AsyncIter.filterMap` do the same filtering lazily on plain inputs.
Each callback `Err` skips one item. The async version also accepts an async callback.

Details that matter:

- `Arr.partition` accepts type guards, so each side has the narrowed type.
- `Arr.groupByProp` preserves discriminated union variants. Every group that is present holds at least one item.
- `Obj.fromEntries` keeps literal keys from fixed tuples. Keys from a dynamic iterable become optional.
  When a key repeats, the last entry wins.

For lazy batching, use `Iter.chunkValues` or `AsyncIter.chunk` with plain values. `Iter.chunk` batches
synchronous Results and stops at the first error. Both stream modules also have plain `uniqueBy` and
`zipWith`. Pairing stops at the shorter source and can consume one extra item from the left.

### Comparing records

Use `Equal.equals` to check whether a record has changed. Use `Equal.by` to compare only
the fields that identify an item.

```ts
import { Equal } from "modus.ts"; // or import * as Equal from "modus.ts/equal"

const saved = { sku: "ABC", warehouse: "NY", stock: 10 };
const incoming = { ...saved, stock: 12 };
const sameItem = Equal.by((item: typeof saved) => [item.sku, item.warehouse]);

sameItem(saved, incoming);     // true
Equal.equals(saved, incoming); // false
```

Records compare by own enumerable string and symbol keys, regardless of key order.
Arrays preserve order and distinguish holes from explicit `undefined`. Cycles are supported.
Comparisons require matching prototypes. Map values compare recursively, while Map keys
and Set members follow native membership rules.

Modus decimals, fractions, durations, dates, times, instants, bytes and fluent core collections of the same class compare by value.
Other classes default to identity. Define `[Equal.symbol](other: unknown): boolean` on a
class to supply its own comparison. `Equal.isEqual(value)` checks for this method.

### Fluent arrays, maps and sets

Use `make` for individual items, `from` to snapshot an iterable, or `empty` with
explicit type arguments such as `Map.empty<string, number>()`. The existing
functions still accept native collections. You can also import the namespaces
directly from `modus.ts/array`, `modus.ts/map` and `modus.ts/set`.

```ts
import { Arr, Map, Set } from "modus.ts";

const names = Arr.make("Ada", "Al", "Lin", "Ada")
  .filter(name => name.length > 2)
  .map(name => name.toUpperCase())
  .toSet();

names.toArray(); // ["ADA", "LIN"]

const prices = Map.make(["apple", 10], ["pear", 5]);
const adjusted = prices.set("banana", 20)
  .map(price => price * 2)
  .filter(price => price > 15)
  .toRecord();
// { apple: 20, banana: 40 }
prices.size; // 2

const permissions = Set.make("read", "write")
  .add("admin")
  .difference(Set.make("write"));
permissions.toArray(); // ["read", "admin"]
```

All three wrappers are iterable. Updates preserve previous versions and may
reuse the original object for a no-op. Immutability is shallow. Items inside
the collection keep their original references.

**Migration for Map and Set constructors.** These now return wrappers, including
`fromIterable` and `Map.fromRecord`. Native `instanceof` checks no longer match.
Use `.toMap()`, `.toSet()` or `.toArray()` for independent mutable copies.
The map implements `ReadonlyMap`. The set's algebra returns fluent sets, so use
`.toSet()` when a TypeScript API requires the native ESNext `ReadonlySet` interface.
Alias the namespaces as `Map as Maps` and `Set as Sets` when you also need the
global constructors.

Maps and sets use native key and member equality. Object identity matters and
`NaN` matches itself. `Map.getOrElse` only calls the fallback for a missing key,
even when a stored value is `undefined`. For shared keys, `Map.union` keeps the
right value, `Map.intersection` keeps the left value, and `Map.mergeWith` lets
you combine both. Both modules' `filterMap` helpers keep successful Results.

## Tuples and queues

Import from `modus.ts` or use `modus.ts/tuple` and `modus.ts/queue` directly.
`Tuple.make` keeps literal types. Selection and transformation preserve the types of untouched positions.

```ts
import { Queue, Tuple } from "modus.ts";

const job = Tuple.make("resize", 640);
const dimensions = Tuple.pick(job, [1, 0]); // [640, "resize"]

const jobs = Queue.bounded<[string, number]>(2);
await Queue.offer(jobs, job);
Queue.end(jobs);
const batch = await Queue.collect(jobs); // Ok([["resize", 640]])
```

A bounded queue waits for space, so run a consumer concurrently when producing more
than the buffer can hold. Capacity zero pairs each producer with a reader.
`Queue.dropping` rejects overflow and `Queue.sliding` evicts the oldest item.

`Queue.take` waits for one item and returns a promised Result. `Queue.takeUnsafe`
returns a Result immediately or `undefined` if it would block. After the buffer and
pending offers drain, readers receive `Queue.Done` for normal completion or the
error supplied to `Queue.fail`. `Queue.collect` treats normal completion as success.
`Queue.shutdown` discards buffered items and releases waiting operations immediately.

## Concurrency, retries and caching

Use `Semaphore` to limit concurrent work and `Deferred` to share a single completion.
A semaphore grants requests in FIFO order. `withPermits` releases its permits even
if the callback rejects. An optional `AbortSignal` cancels a pending acquisition.

```ts
import { Deferred, Semaphore } from "modus.ts";

const ready = Deferred.make<string>();
const limit = Semaphore.make(2);
const job = Semaphore.withPermits(limit, 1, async () => {
  const config = await Deferred.await(ready);
  return config.unwrap().toUpperCase();
});
Deferred.succeed(ready, "local");
(await job).unwrap(); // "LOCAL"
```

`Schedule.retry` retries an operation that returns an `Err`. The retry count
excludes the initial attempt. Delays and cache TTLs are in milliseconds.

```ts
import { Cache, Result, Schedule } from "modus.ts";

const prices = Cache.make<string, number, string>({ capacity: 100, ttl: 60_000 });
const policy = Schedule.jitter(Schedule.exponential(100, { retries: 3 }));
let attempts = 0;
const price = await Cache.getOrLoad(prices, "apple", () =>
  Schedule.retry(policy, () => ++attempts === 1 ? Result.err("busy") : Result.ok(2))
);
price.unwrap(); // 2
```

The third cache type parameter specifies the shared loader error type. Concurrent
requests for the same key share one load. Only successes are cached. Invalidating
a key prevents a pending load from writing back after it finishes.

Direct imports use `modus.ts/semaphore`, `modus.ts/deferred`, `modus.ts/schedule` and `modus.ts/cache`.

## Parsing and validating data

`Json`, `Toml` and `Yaml` parse and validate in one call with `decode`:

```ts
import { Json } from "modus.ts";
import { z } from "zod";

const Config = z.object({ port: z.number().int().min(1).max(65535) });

Json.decode(Config, '{"port":8080}'); // Ok({ port: 8080 })
```

To keep the two steps apart, parse first and validate with `Schema.parse`. This is useful when the
raw value comes from somewhere else, or you want to log it before validating.

```ts
import { Json, Result, Schema } from "modus.ts";

const config = Result.gen(function* () {
  const raw = yield* Json.parse('{"port":8080}');
  const settings = yield* Schema.parse(Config, raw);
  return Result.ok(settings);
});
```

`Schema.parse` requires a synchronous schema and returns `Schema.AsyncSchemaError` otherwise. For a
schema with async refinements, use `Schema.parseAsync`.

XML has no types, so `Xml.decode` works differently. See [XML](#xml) below.

## XML

`Xml` is a strict XML 1.0 reader and a Canonical XML 1.0 writer.

```ts
import { Result, Xml } from "modus.ts";
import { z } from "zod";

const invoice = z.object({ total: z.number() });

const totals = Result.gen(function* () {
  const shape = yield* Xml.shape(invoice); // read the schema once, reuse for every document
  const first = yield* shape.decode("<invoice><total>10</total></invoice>");
  const second = yield* shape.decode("<invoice><total>15</total></invoice>");
  return Result.ok(first.total + second.total);
});

// Ok(25)
```

Pick the entry point that fits your input:

| You have | Use |
|---|---|
| A whole document and a schema | `Xml.decode(schema, text)` |
| The same schema for many documents | `Xml.shape(schema)`, then `shape.decode(text)` |
| A whole document, as a tree | `Xml.parse(text)`, which is namespace-aware. `element.canonical()` writes canonical output. |
| Tokens, one at a time | `Xml.events` |
| Chunked or streamed input | `Xml.eventsAsync` or `Xml.eventChunks` |
| A large file of repeated records | `Xml.elements`, which yields one matching record at a time |

`Xml.decode` reads structure from the schema when it can (Zod, or anything exposing
`~standard.jsonSchema`; otherwise pass `{ json }`). If it cannot, it maps the document to a plain
value with `Xml.toValue` and validates that. The mapping (`"@attr"`, `"#text"`, arrays) and what the
fast path skips are documented on `Xml.decode`.

The reader is strict. DTDs are refused, only the five predefined entities and character references
resolve, and every error carries `line` and `column`. Throughput is roughly 40–55 MB/s on a
synthetic document in our benchmarks. The W3C conformance suite has not been run.

## HTTP

Import from `modus.ts`, `modus.ts/http`, or one module such as `modus.ts/http/HttpBody`. The client takes
native Fetch inputs and options. To use a framework's `fetch` (for relative URLs or request context),
pass it as the `fetch` option.

```ts
import { HttpBody, HttpClient, Result } from "modus.ts";
import * as z from "zod";

const User = z.object({ id: z.number(), name: z.string() });

// A JSON endpoint: the schema decides the success type.
const getUser = (url: URL) => HttpClient.fetch(url, { output: User, timeoutMs: 5000 });

const createUser = (url: URL, name: string) =>
  HttpClient.fetch(url, { method: "POST", body: { name }, output: User });

// Keep the response and decide about the status yourself.
const readUser = (url: URL) =>
  Result.gen(async function* () {
    const response = yield* Result.await(HttpClient.fetch(url, { as: "response", timeoutMs: 5000 }));
    const ok = yield* HttpClient.checkStatus(response);
    return HttpBody.decode(User, ok);
  });
```

`as` chooses how the body is read:

| `as` | Result on 2xx | Status check |
|---|---|---|
| `"json"` (default) | The parsed JSON. With `output`, the validated value. Without it, `unknown`. | Yes |
| `"text"` | A `string` | Yes |
| `"bytes"` | A `Uint8Array` | Yes |
| `"response"` | The unread `Response`, for any status | No. Only transport errors are `Err`. |

Other behavior to know:

- **Non-2xx is an error.** Except for `as: "response"`, a non-2xx status returns a tagged error from `HttpStatus` (`NotFoundError` for 404, `TooManyRequestsError` for 429, `StatusError` for unmapped codes; match them with `err.match({...})` or `matchErrorPartial`).
  It keeps the `Response`, so you can still read the error body.
- **Request bodies.** Plain objects and arrays are serialized to JSON, and `Content-Type: application/json`
  is added unless you set one. Native Fetch bodies pass through unchanged. If serialization fails you get a
  `JsonError` and no request is sent.
- **Timeouts** stay active while the body is read. A failure after headers arrive is an `HttpBody.ReadError`
  with the underlying cause. A timeout is `TimeoutError`, and an abort through your `signal` is `AbortError`.
- **Bodies are read once.** To read incrementally, use `as: "response"` and iterate `HttpBody.stream(response)`.
  Breaking out of the loop cancels the reader.

### Named routes

`HttpClient.create` builds typed calls that share a base URL and Fetch defaults. A `:name` in a
path stands for one whole path segment.

```ts
const api = HttpClient.create({
  baseURL: "https://example.com/api",
  headers: { authorization: "Bearer token" },
  timeoutMs: 5000,
  routes: {
    getUser: { path: "/users/:id", output: User },
    createUser: {
      path: "/users",
      method: "POST",
      input: z.object({ name: z.string() }),
      output: User,
    },
  },
});

const user = await api.getUser({ params: { id: 1 } });          // Result<User, …>
const created = await api.createUser({ body: { name: "Ada" } });
```

- Path values are URL-encoded. Empty, `.` and `..` values are rejected.
- A route with `input` validates `body` and encodes it as JSON.
- A route with `output` validates the response, exactly like `HttpClient.fetch`. A route without `output`
  resolves to the unread `Response` for any status.
- Headers passed to a call override the defaults.

### Cookies

Use `Cookies.get` for one request cookie or `Cookies.parse` for all of them.
Both accept a missing header. An empty cookie has the value `""`.

```ts
import { Cookies } from "modus.ts";

Cookies.get("theme=dark; lang=en", "theme"); // "dark"
Cookies.parse("city=New%20York; lang=en"); // { city: "New York", lang: "en" }
Cookies.stringify({ city: "New York", lang: "en" }); // Ok("city=New%20York; lang=en")
```

For responses, append each `Set-Cookie` value separately. To expire a cookie,
reuse its original path and domain.

```ts
function themeResponse(theme: "dark" | "light" | null) {
  const scope = { path: "/" };
  const cookie = theme === null
    ? Cookies.remove("theme", scope)
    : Cookies.serialize("theme", theme, { ...scope, maxAge: 3600 });

  return cookie.match({
    ok: value => new Response(null, { headers: { "Set-Cookie": value } }),
    err: error => new Response(error.reason._tag, { status: 500 }),
  });
}
```

### Query parameters

`UrlParams.decode(schema, params)` hands the schema an array of strings for every key that is
present, even when it appears once. Absent keys are missing. The schema decides how to handle
duplicates and how to convert strings into numbers or booleans.

## Dates and times

`Date`, `Time`, `DateTime` and `Instant` use native Temporal when the host has it and fall back to
`temporal-polyfill/full` otherwise, without touching globals. Values are immutable `PlainDate`,
`PlainTime`, `PlainDateTime` and `Instant` objects. Import `Temporal` from `modus.ts` for the same
constructors and `instanceof` checks.

Use `Instant.fromEpochMilliseconds(ms)` with an injected clock. Format the result with
`Instant.format(v, { timeZone, smallestUnit: "second" })` for ISO text with the zone’s offset,
or use `Instant.toDate(v, timeZone)` for the local calendar date.

`Date` shadows JavaScript's built-in, so import it under another name to keep both in scope:

```ts
import { Date as CalendarDate, DateTime, Result, Time } from "modus.ts";

const meeting = Result.gen(function* () {
  const day = yield* CalendarDate.parse("2024-02-29");
  const clock = yield* Time.parse("21:00");
  const local = DateTime.combine(day, clock);
  const instant = yield* DateTime.toInstant(local, "America/Mexico_City");
  return Result.ok(instant.toString());
});

// Ok("2024-03-01T03:00:00Z")
```

- `DateTime.parse` reads a local clock reading with no zone.
- For a timestamp that has a UTC offset or `Z`, use `DateTime.fromInstant(timestamp, zone)` to
  see it on a clock in the target zone.
- Around daylight-saving changes a local time can be skipped or repeated. Pass
  `{ disambiguation: "reject" }` to `toInstant` or `toZoned` to get an error instead of a guess.

### Fixed durations

`Duration` stores signed elapsed time as bigint nanoseconds. A day is always 24 hours.
Use calendar arithmetic for months, years and local days across daylight saving changes.

```ts
import { Duration } from "modus.ts"; // or import * as Duration from "modus.ts/duration"

const wait = Duration.add(Duration.minutes(1), Duration.seconds(30));
Duration.format(wait);                 // "1m 30s"
Duration.toMillis(wait);               // 90000 for HttpClient's timeoutMs
Duration.toSeconds(wait);              // 90 for Cookies' maxAge
Duration.parse("-1.5 seconds").unwrap(); // equivalent to Duration.millis(-1500)
```

Unit constructors from `nanos` through `weeks` take safe integers or bigints and panic on
invalid numbers. For dynamic values use `Duration.make(count, "ms")` or `Duration.parse(text)`.
Both return a `Result`. A leading sign applies to the whole span. Parsing and division reject
fractional nanoseconds. Multiplication and division take integer factors and return a `Result`.

`toNanos` is exact. Other numeric conversions can round. `toTemporal` returns a checked
clock-only duration, and `fromTemporal` rejects nonzero months and years.

## Logging

`Console` forwards to the platform console. `Console.withGroup` and `Console.withTime` close their
group or timer when the callback finishes, including when an async callback rejects.

`Logger.create` defaults to pretty console output at `Info` and above. Configuration is local to each
instance. A child inherits the threshold and destination, adds context, and leaves its parent unchanged.

```ts
import { Logger } from "modus.ts";

const app = Logger.create({
  logger: Logger.consoleJson,
  minimumLevel: "Info",
  annotations: { service: "billing" },
});

const request = app.child("invoices").with({ requestId: "r1" });
request.info("invoice saved", { rows: 3 });
if (request.isEnabled("Debug")) request.debug("diagnostics");
```

- `child("invoices")` appends a category segment. JSON preserves the path as an array.
  Text output joins segments with dots. Set `category: ["billing"]` in `create` to start at a root.
- `with(fields)` binds context. Per-call fields take precedence. The existing `child(fields)` works too.
- `Logger.combine` sends entries to several destinations.
- Loggers accept explicit timestamps, annotations, causes and span durations.
- Formatters do not redact secrets. Include only fields you are willing to disclose.
- `Logger.consolePretty` has no colors by default in shared code. Pass `colors: true` for ANSI.
  The Node adapter detects the terminal for you.

To write to a file, use `Logger.toFile` from [`@modus.ts/platform-node`](../platform-node/README.md#logging).

## Platform entry points

Pick the host once, at the application boundary.

| Import | You get |
|---|---|
| `modus.ts/platform` | Web `Crypto`, `Console`, `Logger`, `LogLevel`, the `FileSystem` interface and `FileSystemError`. Loads no Node built-ins. |
| [`@modus.ts/platform-node`](../platform-node/README.md) | Node `FileSystem` and `Path`, synchronous SHA-2 and HMAC, terminal and file logging |
| [`@modus.ts/platform-browser`](../platform-browser/README.md) | Reading and writing user-provided files, typed `localStorage` |

```ts
import { Crypto, FileSystem, Path } from "@modus.ts/platform-node";

const file = await FileSystem.readFile(Path.join("data", "invoice.xml"));
const fingerprint = file.andThen(Crypto.sha256Hex);
```

## Development

```sh
pnpm test        # node --test
pnpm typecheck   # tsc, for Node and for the browser configuration
```

The source needs a Node version with native TypeScript type stripping, so it uses no parameter
properties or enums.

## License notices

See [NOTICE](./NOTICE). The TOML parser is ported from Effect (MIT) and `toml` (MIT).
