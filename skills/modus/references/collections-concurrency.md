# Collections, composition, concurrency and logging

## pipe and flow

`pipe(value, ...steps)` runs steps now; `flow(...steps)` builds a reusable function (the first step
may take several arguments). Use `.map` / `.andThen` to work inside a Result. Promises pass through
without awaiting. Up to ten steps with inferred types.

```ts
import { Arr, Num, flow, pipe } from "modus";

const parseQuantity = flow((text: string) => text.trim(), Num.parseInteger);
const total = pipe([" 12", "3", "0"], cells => Arr.traverse(cells, parseQuantity), r => r.map(Num.sum));
// Ok(15)
```

## Arrays and records

`Arr` and `Obj` accept readonly arrays and never change their input.

| Need | Use |
|---|---|
| Every item must parse | `Arr.traverse(items, f)` → `Ok(values)` in order, or the first `Err` (stops early) |
| Drop items that fail | `Arr.filterMap(items, f)` |
| Keep failures for reporting | `Arr.partitionMap(items, (x, i) => f(x).mapError(error => ({ row: i + 1, error })))` → `[values, failures]` |
| Best item by key | `Arr.firstBy(rows, [row => row.score, "desc"])` → item or `undefined` |
| Lookup by key | `Arr.indexBy(rows, row => row.id)` |
| Group a discriminated union | `Arr.groupByProp` (keeps variant types) |
| Split with a type guard | `Arr.partition` (each side narrowed) |
| Record from keys | `Obj.fromKeys(keys, k => value)`; `Obj.fromEntries` keeps literal keys from fixed tuples |
| Averages | `Num.averageBy(rows, r => r.score)` → `Result` (empty input is an error) |

## Fluent Arr, Map, Set

Import `Arr` from `modus.ts` and `Map`, `Set` and `Tuple` from `@modus.ts/data-structures`. Array conversions return native maps and sets.

`Arr.make(...)`, `Map.make([k, v], ...)`, `Set.make(...)` (and `from`, `empty<K, V>()`) return
immutable, iterable wrappers with chainable `map`/`filter`/`set`/`add`/`difference`… Updates return
new versions; immutability is shallow.

- Native `instanceof Map/Set` fails on them; use `.toMap()`, `.toSet()`, `.toArray()`, `.toRecord()` for native copies.
- Alias the imports (`Map as Maps`, `Set as Sets`) when you still need the global constructors.
- `Map.union` keeps the right value, `Map.intersection` the left, `Map.mergeWith` combines. `Map.getOrElse` only calls the fallback for a missing key.

## Equality

`Equal.equals(a, b)` is structural (records by own keys regardless of order, arrays by order,
cycles supported, prototypes must match). Modus decimals, fractions, durations, dates and bytes
compare by value. `Equal.by(item => [item.sku, item.warehouse])` builds a comparator on identifying
fields. Implement `[Equal.symbol](other)` on your own classes to opt in.

## Exact numbers

`BigDecimal` (scaled decimals, explicit `RoundingMode`) for money, `Rational` for exact fractions,
`BigInt` helpers for arbitrary integers. Don't do money math in floating point.

## Concurrency

```ts
import { Deferred, Semaphore } from "modus.ts";
import { Queue } from "@modus.ts/data-structures";

const limit = Semaphore.make(4);
const results = await Promise.all(urls.map(url => Semaphore.withPermits(limit, 1, () => download(url))));
```

- `Semaphore`: FIFO weighted permits. `withPermits` releases even when the callback rejects; an `AbortSignal` cancels a pending `acquire`.
- `Deferred.make<A, E>()`, `Deferred.succeed` / `fail` / `complete`, `Deferred.await(d)` → `Promise<Result<A, E>>`. One completion shared by all waiters.
- `Queue.bounded(n)` waits for space (run a consumer concurrently), `Queue.dropping` rejects overflow, `Queue.sliding` evicts the oldest; these three return `Result<Queue, InvalidCapacity>`. `Queue.unbounded()` returns a plain queue. `Queue.offer`, `Queue.take` (promised Result), `Queue.end` for normal completion, `Queue.fail(q, error)`, `Queue.collect`, `Queue.shutdown` (discard and release waiters).

## Retries

```ts
import { Schedule } from "modus";

const policy = Schedule.jitter(Schedule.exponential(100, { retries: 3 }));
const result = await Schedule.retry(policy, () => loadPrice(sku)); // op returns Result or Promise<Result>
```

- `Schedule.fixed(ms, { retries })`, `Schedule.exponential(ms, { retries })`, `Schedule.jitter(policy)`, `Schedule.whileError(policy, error => retryable)`.
- The retry count excludes the first attempt. Delays are milliseconds. A custom schedule is `(retry, error) => delayMs | undefined`.
- Only `Err` triggers a retry; a throw is a `Panic`. Pass `{ sleep }` in tests to avoid real waiting.

## Cache

```ts
const prices = Cache.make<string, number, LoadError>({ capacity: 100, ttl: 60_000 });
const price = await Cache.getOrLoad(prices, "apple", () => fetchPrice("apple"));
```

LRU with TTL (ms). Concurrent requests for a key share one load; only successes are cached;
invalidating a key stops a pending load from writing back. The third type parameter is the loader error.

## Logging

```ts
import { Logger, Sink, Formatter } from "modus.ts/Log";

const app = Logger.create({ sinks: [Sink.console({ formatter: Formatter.json })], minimumLevel: "Info", annotations: { service: "billing" } });
const request = app.with({ requestId });
request.info("invoice saved", { rows: 3 });
if (request.isEnabled("Debug")) request.debug("diagnostics", expensiveDetails());
```

Default is pretty console output at `Info`. Children inherit level and destination and add context.
`Sink.combine` fans out to several destinations. Formatters don't redact plain values, so wrap secrets in `Redacted` (below).
File logging is `toFile` from `@modus.ts/platform-node/Logger`. `Console.withGroup` / `Console.withTime`
close the group or timer even when the callback rejects.

## Secrets

```ts
import { Redacted } from "modus.ts";

const apiKey = Redacted.make(process.env.API_KEY!, { label: "api" });
String(apiKey);            // "REDACTED:api" (also in template strings, JSON.stringify, console.log and log records)
fetch(url, { headers: { authorization: `Bearer ${Redacted.value(apiKey)}` } });
Redacted.equals(apiKey, other); // constant-time for strings and bytes
Redacted.wipe(apiKey);          // later Redacted.value throws a Panic
```

- Default placeholder is `REDACTED`. Options: `label` (shows as `REDACTED:label`) and `placeholder`.
- `Redacted.value` is the only way to read it, so grep for it to audit where secrets are used.
- `wipe(r, { zero: true })` also zeroes a `Uint8Array` value, for every reference to it. It does not erase other copies you made.
- No `Hash`/`Equal` by value on purpose. Compare with `Redacted.equals`.
- This reduces accidental leaks. Code that can call `value` can still read the secret.
