# modus.ts

Import from `modus.ts` or use a subpath such as `modus.ts/Result`
for the dependency-free result runtime.

```ts
import { Result } from "modus.ts";

function divide(a: number, b: number): Result<number, "division by zero"> {
  return b === 0 ? Result.error("division by zero" as const) : Result.ok(a / b);
}

const doubled = divide(12, 3).map(value => value * 2);
if (doubled.ok) console.log(doubled.value); // 8
```

Use `.flatMap()` when the next step returns a `Result`. It skips the callback on
failure and keeps both steps' error types. `Result.flatMap` takes a synchronous
callback. `AsyncResult.flatMap` also accepts a promised Result.

```ts
import { Num } from "modus.ts";

const percent = Num.parse("4")
  .flatMap(value => Num.divide(100, value))
  .map(value => value.toFixed(2));
```

Use `.mapAsync(fn)` when a callback returns a promise and you need an
`AsyncResult` on both branches. Ordinary `.map(fn)` may return a synchronous
failure when it skips the callback. Await the result before chaining in that
case. The same caveat applies to conditional asynchronous side effects and
recovery on a synchronous Result.

## Checked inputs

`Cache.make`, `Semaphore.make`, `Bytes.random`, `Arr.chunk`, `Str.truncate`,
`Str.repeat`, `Str.padStart` and `Str.padEnd` return Results. Check `.ok` or
compose them with `Result.gen`. Chunking a stream validates its size before
returning the lazy generator. Use `Iter.chunkValues` and `AsyncIter.chunkValues`
for plain values and `Iter.chunk` for Result items.

```ts
import { Arr, Str, Result } from "modus.ts";

function batches(label: string, width: number, size: number) {
  return Result.gen(function* () {
    const title = yield* Str.truncate(label, width);
    return yield* Arr.chunk([...title], size);
  });
}
```

## Service

Extend `Service<Dependencies>` to receive a single typed object through the
inherited constructor. The protected `this.deps` is a shallow readonly view
of that object. Each instance keeps the references you pass in.

```ts
import { Result, Service } from "modus.ts";

class Users extends Service<{
  lookup: (id: string) => Result<string, "missing">;
}> {
  greet(id: string) {
    return this.gen(function* () {
      const name = yield* this.deps.lookup(id);
      return `Hello, ${name}!`;
    });
  }
}

const users = Users.make({
  lookup: id => id === "1" ? Result.ok("Ada") : Result.error("missing"),
});
const greeting = users.greet("1"); // Result<string, "missing">
```

`Users.make(deps)` and `new Users(deps)` both create a fresh `Users` instance.

`this.gen` binds the generator to the instance and returns a `Result` or
`AsyncResult` according to the generator. Use `this.genCatching` to capture
exceptions, optionally passing a second function to map the cause to a
domain error. Both helpers are protected.

## Function

Use `pipe` to transform a value immediately and `flow` to build a reusable function.
Both pass each return value directly to the next step, including promises and Results.

```ts
import { flow, pipe } from "modus.ts/Function";

const normalize = flow((s: string) => s.trim(), s => s.toLowerCase());
const length = pipe("  Ada ", normalize, s => s.length); // 3
```

## Deferred

A `Deferred` shares one `AsyncResult` with all waiters. The first call to
`succeed`, `fail`, or `complete` wins. Later attempts return `false`.

```ts
import { Deferred } from "modus.ts";

const ready = Deferred.make<string, "cancelled">();
const greeting = Deferred.await(ready).map(name => `Hello, ${name}!`);
Deferred.succeed(ready, "Ada");
const result = await greeting; // Ok("Hello, Ada!")
```

## Console

Use the global console or bind a custom target with `Console.make`. Only `log`
is required. Missing output methods fall back to `log`. Groups and timers
run the callback even when the target lacks a matching start or end method.

```ts
import { Console, Result } from "modus.ts";

const lines: string[] = [];
const output = Console.make({ log: (...args) => { lines.push(args.join(" ")); } });
output.info("ready");

const measured = Console.withTime(() => Result.ok(3), "count");
Console.withGroup(() => Console.log(measured), { label: "Report" });
```

Groups and timers close when work finishes, including promise rejection.
`Result` failures pass through and `AsyncResult` stays chainable. Use distinct
timer labels for overlapping tasks.

## Clock

`Clock.now()` reads the system wall clock as a `Temporal.Instant`. Use
`Clock.monotonic()` for elapsed milliseconds, comparing readings from the
same clock. `Clock.sleep(delay, signal?)` returns an `AsyncResult` with
`Clock.InvalidDuration` or `Clock.Interrupted` on failure.

```ts
import { Cache, Clock, Temporal } from "modus.ts";

const clock = Clock.manual();
const created = Cache.make<string, number>({ capacity: 1, ttl: 5000, clock });
if (created.ok) {
  const cache = created.value;
  Cache.set(cache, "answer", 42);

  const delay = Temporal.Duration.from({ seconds: 5 });
  const waiting = clock.sleep(delay);
  const advanced = clock.advance(delay);
  if (advanced.ok) {
    await waiting;
    Cache.get(cache, "answer"); // undefined
  }
}
```

`Clock.manual(start?)` starts at the supplied instant or the Unix epoch.
`advance` synchronously moves both readings and resolves existing waits in
deadline order. Promise continuations run afterward. Advance one step at a
time when a continuation schedules another wait. Invalid advances leave
the clock unchanged.

Sleep and advance accept nonnegative milliseconds or fixed Temporal durations
in hours or smaller units. Use `Clock.milliseconds(delay)` for a checked
conversion to numeric TTLs or retry delays. Calendar units require a reference
date, so use 24 hours for a fixed elapsed day.

Pass `{ clock }` to `Cache.make`, `Schedule.retry` or `Alarm.make`. For
calendar queries pass `clock.now()` as the starting instant to `Cron.next`,
`Cron.prev` or `Cron.sequence`. The existing cache clock callback and retry
`sleep` override remain available. An unsuccessful clock wait stops retries
and returns the clock error.

## Cron and Alarm

`Cron` computes calendar occurrences. Five fields start with minutes, six
start with seconds. Expressions support lists, ranges, steps and three-letter
month and weekday names. UTC is the default. Missing local times are skipped.
For repeated times, choose `onDstOverlap` as `"earlier"` (default), `"later"`
or `"both"`. `parse` and `make` return a Result with `CronParseError` on invalid
input. `next` and `prev` exclude the supplied instant and return a Result
with `CronSearchError` if no instant is available. `sequence` yields Results
and ends after the first error.

```ts
import { Alarm, Cron } from "modus.ts";

const weekdays = Cron.parse("0 9 * * MON-FRI", {
  timeZone: "America/Guayaquil",
});

async function scheduleNext() {
  const next = weekdays.flatMap(calendar => Cron.next(calendar));
  if (next.ok) await alarm.set(next.value);
  else console.error(next.error);
}

const alarm = Alarm.make(async at => {
  console.log("Scheduled for", at.toString());
  await scheduleNext();
}, { onError: console.error });

await scheduleNext();
// Call await alarm.delete() to cancel a pending delivery.
```

Each alarm holds one instant. Setting it replaces the previous deadline.
The local timer clears its slot before delivery, has no automatic retries
and disappears on restart. Inspect `alarm.lastError()` for the latest wait or
handler failure. The optional `onError` callback receives its original cause. For durable delivery, implement `Alarm.Backend<E>`
with `get`, `set` and `delete`, pass it to `Alarm.fromBackend`, and register
the handler with your host. Persist any required job state there.

## Schedule and Cache

`Schedule.retry` runs immediately and retries returned errors according to
the policy. The retry count excludes the first attempt. A thrown defect
rejects the operation with a Panic. `Cache.getOrLoad` shares in-flight work
per key and caches successful values only.

```ts
import { Cache, Result, Schedule } from "modus.ts";

const prices = Cache.make<string, number, "busy" | Schedule.RetryError>({ capacity: 100, ttl: 60_000 });
const policy = Schedule.jitter(Schedule.exponential(100, { retries: 3 }));

async function price(id: string, load: (key: string) => Promise<Result<number, "busy">>) {
  if (!prices.ok) return prices;
  return Cache.getOrLoad(prices.value, id, key => Schedule.retry(policy, () => load(key)));
}
```

The schedule factories return Results. `retry`, `jitter` and `whileError`
accept those Results directly. An invalid configuration skips the operation.
`Schedule.RetryError` covers policy and clock failures. Custom policies can
return a delay in milliseconds or `undefined` to stop.

Delays and TTLs are in milliseconds. The cache evicts the least recently
used entry at capacity. Both cache contents and retry progress are local
to the current process.

## Semaphore

Local semaphores allocate and release permits synchronously. A waiting
`acquire` returns an `AsyncResult`. Requests are served in arrival order,
even when a smaller request could fit first.

```ts
import { Semaphore } from "modus.ts";

const uploads = Semaphore.make(4);
if (uploads.ok) {
  const permit = uploads.value.tryAcquire(2);
  if (permit.ok) permit.value?.release();
  const result = await uploads.value.withPermits(1, () => fetch("/status"));
}
```

A local `tryAcquire` returns `Ok(undefined)` for contention and an
`InvalidWeight` error for an invalid count. Invalid capacity fails before
the backend factory runs.

To coordinate across runtimes, supply a factory for a `Semaphore.Backend<E>`.
Core calls the factory once with the validated capacity. Bind it to a shared
resource in your application and use the same capacity for every participant.

```ts
import { Semaphore } from "modus.ts";

function uploads<E>(connect: (capacity: number) => Semaphore.Backend<E>) {
  return Semaphore.make(4, { backend: connect });
}
```

Implement `available()`, `tryAcquire(count)` and `acquire(count, signal?)`
with promises of Results. Reserve permits atomically and return a lease whose
`release()` captures the reservation ID. Return `Result.ok(undefined)` for a
busy nonblocking attempt. Cancel queued waits with `Semaphore.Interrupted`.
The backend owns fairness, idempotent release, expiry and crash recovery.

With a backend, await inspection, nonblocking attempts and manual release too.
`withPermits` waits for release before completing. An acquisition failure skips
the callback. A release failure replaces a successful callback result. If the
callback throws, its Panic propagates after cleanup. Return expected backend
failures as Results so a rejected cleanup promise cannot mask that Panic.

## Thunk

`Thunk.make(id, init)` runs `init` on the first call and returns the same value
afterwards. Declare it at module scope and read it where the value is needed.

```ts
import { Thunk } from "modus.ts";

const db = Thunk.make("db", () => connect(process.env.DATABASE_URL));
const first = db();
const again = db(); // same connection, `init` did not run twice
```

A synchronous throw leaves the thunk uninitialized, so the next call retries.
A returned promise is stored as is, including a rejection. Thunks with the same
`id` do not share values.

## Redacted

`Redacted.make(secret, { label })` wraps a value so string, template, JSON and
`util.inspect` output show `REDACTED` (or `REDACTED:label`). Read it back with
`Redacted.value` at the point of use.

```ts
import { Redacted } from "modus.ts";

const apiKey = Redacted.make("sk-123", { label: "api" });
`${apiKey}`;                   // "REDACTED:api"
Redacted.value(apiKey);        // "sk-123"
Redacted.equals(apiKey, apiKey); // constant-time for strings and bytes
Redacted.wipe(apiKey);         // later Redacted.value raises a Panic
```

This prevents accidental leaks. It does not hide the value from code that calls
`value`. `wipe(secret, { zero: true })` also zeroes a typed array, which affects
every reference to it.

## Fixed-point numbers with Num

Convert decimal text to scaled safe integers without floating-point rounding.
The precision is the number of fractional digits. Short fractions are padded
and extra digits are rejected, including trailing zeros.

```ts
import { Num } from "modus.ts";

const cents = Num.parseFixed("12.3", 2); // Ok(1230)
const price = cents.flatMap(n => Num.formatFixed(n, 2)); // Ok("12.30")
```

Malformed text and scaled overflow return `Num.ParseError`. Invalid precision,
unsafe integers passed to the formatter and output length limits return
`Num.InvalidNumberError`.

## Random

Use `Random` for simulations and tests. The default generator uses `Math.random`.
Each call to `withSeed` creates an independent, repeatable sequence. Neither
generator is suitable for secrets.

```ts
import { Random } from "modus.ts";

const rng = Random.withSeed("game");
const roll = rng.nextIntBetween(1, 6); // Result<number, Random.InvalidRangeError>
const suit = rng.choice(["hearts", "clubs", "diamonds", "spades"]);
const deck = rng.shuffle([1, 2, 3]);
```

`nextBetween` excludes the upper bound. `nextIntBetween` rounds bounds inward
and includes both endpoints unless you pass `{ halfOpen: true }`. Invalid
ranges return a typed error. `choice` returns `undefined` for empty input.
`shuffle` always returns a new array.

## Temporal and DateTime

`Temporal` is the standard API from a vendored copy of `temporal-polyfill/full`
(no runtime dependency). Native `Temporal` is used when the runtime has it. `DateTime` parses strings into Temporal values and returns
a `Result`. Each tagged error includes the input and original cause.

```ts
import { DateTime, Temporal } from "modus.ts";

const date = DateTime.parseDate("2024-02-29");
if (date.ok) console.log(date.value.add({ days: 1 }).toString()); // 2024-03-01

const delay = DateTime.parseDuration("5 minutes");
if (delay.ok) console.log(Temporal.Now.instant().add(delay.value));
```

Use `parseDate`, `parseTime` and `parseDateTime` for local values,
`parseZonedDateTime` for a bracketed time zone and `parseInstant` for an
exact timestamp with an offset or `Z`.

`parseDuration` accepts ISO durations and signed elapsed quantities from weeks
to nanoseconds. For example, `1 day` means exactly 24 hours, while `P1D`
advances one calendar day and can cross a clock change.

## Development

The public types and factory live in `src/Result/Result.ts`. The implementation,
matcher and helpers live in `src/internal`. Run `vp test run` and
`pnpm typecheck` from this directory to check behavior and type inference.

Tests use the global Vite+ installation. If a fresh checkout cannot resolve
`vite-plus/test`, link the global package from the workspace root after installing
dependencies. For the default Unix installation, run the following command.

```sh
ln -s "$HOME/.vite-plus/current/node_modules/vite-plus" node_modules/vite-plus
```

The initial implementation and tests come from
[typescript-result 3.5.2](https://github.com/everweij/typescript-result/tree/26e86ac5cf36176b3f5f23e4f7cccc937149a739/docs).
Local imports use TypeScript extensions and runtime constructors use explicit
fields so that Node can strip types in the workspace. See NOTICE and LICENSE.md.

## Schema validation

Use any Standard Schema v1 validator. Modus preserves the validator's output
type and the original issues, including nested paths.

```ts
import { Schema } from "modus.ts";
import * as z from "zod";

const Port = z.number().int().min(1).max(65535);
const result = Schema.parse(Port, 8080);
if (result.ok) console.log(result.value);

const config = await Schema.parseAsync(Port, 8080).map(port => ({ port }));
```

Reported issues become a `SchemaError`. If validation returns a promise,
`parse` returns an `AsyncSchemaError`. Use `parseAsync` for either kind of
validator. It returns an `AsyncResult`. Validator exceptions and rejections
return a failed result with a `ValidatorError`. Its `cause` preserves the original
thrown value, so callers can distinguish validator failures from invalid input.

## Data classes

| Constructor | Comparison | Exhaustive matching | `yield*` in `Result.gen` |
| --- | --- | --- | --- |
| `Data.Class` | By field | No | No |
| `Data.TaggedClass(tag)` | By field | Yes | No |
| `Data.Error` | By identity | No | Yes |
| `Data.TaggedError(tag)` | By identity | Yes | Yes |

```ts
import { Data, Equal, Hash } from "modus.ts";

class User extends Data.Class<{ id: number }> {}
class Added extends Data.TaggedClass("Added")<{ user: User }> {}
class Cleared extends Data.TaggedClass("Cleared") {}

function summarize(event: Added | Cleared) {
  return event.match({
    Added: e => `Added user ${e.user.id}`,
    Cleared: () => "Cleared all users",
  });
}

const a = new User({ id: 1 });
const b = new User({ id: 1 });
Equal.equals(a, b); // true
Hash.hash(a) === Hash.hash(b); // true
```

Fields are shallowly readonly. Equality compares instances with the same
prototype and recursively compares arrays and plain records. Avoid mutating
nested data while using it as a key. Hashes are process-local and may collide,
so confirm matches with `Equal.equals`. Cyclic values share a fallback hash.

Use `Match.match(value, handlers)` for plain tagged objects or class instances.
The existing `matchError` export is an alias of the same function.

## Tagged errors

Use a distinct tag for each expected failure. Each class is a native Error
with a literal `_tag`, a matching `name`, and readonly payload fields.

```ts
import { Result, TaggedError } from "modus.ts";

class Missing extends TaggedError("Missing")<{ id: string }> {}
class Forbidden extends TaggedError("Forbidden") {}

function lookup(id: string, allowed: boolean) {
  return Result.gen(function* () {
    if (!allowed) yield* new Forbidden();
    if (!id) yield* new Missing({ id });
    return id;
  });
}

const result = lookup("123", false);
if (!result.ok) {
  const message = result.error.match({
    Missing: error => `Unknown ID: ${error.id}`,
    Forbidden: () => "Access denied",
  });
}
```

Use `Missing.is(value)` to check one class or `TaggedError.is(value)` to
check any Modus tagged error. The standalone `matchError(error, handlers)`
also accepts plain objects with a literal `_tag`. For reusable handlers use
`matchError<Missing | Forbidden, string>(handlers)`.

Declare `message: string` and `cause: unknown` in the payload to pass them
to the native Error constructor. JSON output includes the stack and, for an
Error cause, its name, message and stack. Redact sensitive fields before
sharing logs. A synchronous throw from a tag handler escapes as a `Panic`
with the original exception as its cause.

## Credits

Modus builds on the work of these projects and their authors:

- [temporal-polyfill](https://github.com/fullcalendar/temporal-polyfill) by Adam Shaw. Vendored in core as `Temporal` (MIT, with `temporal-spec` under Apache-2.0).
- [Effect](https://github.com/Effect-TS/effect) by the Effect team. Effect inspired the Modus ecosystem. Across Modus, we’ve drawn on Effect’s API designs, studied its implementations and adapted code directly from its MIT-licensed source.
- [typescript-result](https://github.com/everweij/typescript-result) by Erik Verweij. `Result` and `AsyncResult` are adapted from it (MIT).
- [noble cryptography](https://paulmillr.com/noble/) by Paul Miller. `@modus.ts/crypto` uses `@noble/hashes`, `@noble/curves` and `@noble/ciphers` (MIT).
- [node-forge](https://github.com/digitalbazaar/forge) by Digital Bazaar. A reference for `@modus.ts/pki`.
- [LogTape](https://github.com/dahlia/logtape). A reference for the `Log` design.

License texts for adapted and vendored code are in each package's `NOTICE`.
