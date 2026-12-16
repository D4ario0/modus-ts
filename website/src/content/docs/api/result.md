---
title: Result
description: Create, transform and handle expected failures with Result and AsyncResult. Define tagged errors and identify defects with isPanic.
---

```ts
import { Result, AsyncResult, TaggedError, Panic, isPanic } from "modus.ts";
```

Modus implements its own `Result`. The subpath `modus.ts/Result` exports `Result`, `AsyncResult`, `NonExhaustiveError` and `assertUnreachable`. `TaggedError`, `Panic` and `isPanic` come from the root or from `modus.ts/TaggedError`.

For the reasoning behind the pattern, see [Errors as values](/guides/errors-as-values/).

## Shape and narrowing

`Result<Value, Err>` is a union of `Result.Ok<Value>` and `Result.Error<Err>`. Every Result has three properties:

| Property | On success | On failure |
| --- | --- | --- |
| `ok` | `true` | `false` |
| `value` | the value | `undefined` |
| `error` | `undefined` | the error |

Check `ok` to narrow the union before reading `value` or `error`. Destructuring works too.

```ts
import { Result } from "modus.ts";

function parsePort(text: string): Result<number, "NotANumber" | "OutOfRange"> {
  const n = Number(text);
  if (!Number.isInteger(n)) return Result.error("NotANumber");
  if (n < 1 || n > 65535) return Result.error("OutOfRange");
  return Result.ok(n);
}

const port = parsePort("8080");
if (port.ok) console.log(port.value + 1); // 8081
else console.warn(port.error);

const { ok, value, error } = parsePort("x");
// false, undefined, "NotANumber"
```

`Result.error` keeps a string argument as a literal type, so `"NotANumber"` stays `"NotANumber"` rather than widening to `string`. A Result counts as a success when its `error` is `undefined`, so do not use `undefined` as an error.

Type helpers: `Result.InferValue<T>`, `Result.InferError<T>` and `Result.InferResultFromGenerator<T>`. See [Narrowing and matching](/guides/narrowing/) for more patterns.

## Creating results

| Function | Returns |
| --- | --- |
| `Result.ok(value?)` | A success. With no argument, `Result.Ok<void>`. |
| `Result.error(error)` | A failure. |
| `Result.try(fn, transform?)` | Runs `fn`. A thrown exception becomes a failure, passed through `transform` if given. If `fn` returns a promise, the result is an `AsyncResult` and a rejection becomes a failure. If `fn` returns a Result, it is kept as is. |
| `Result.wrap(fn, transform?)` | A new function that calls `fn` through `Result.try`. |
| `Result.fromAsync(promiseOrFn)` | An `AsyncResult` from a promise or async function. A resolved Result is kept as is. Rejections are not caught. |
| `Result.fromAsyncCatching(promiseOrFn, transform?)` | Like `fromAsync`, but rejections become failures. |
| `Result.all(...items)` | All values in input order, or the first failure. Items may be values, Results, AsyncResults, promises, functions or generator functions. Returns an `AsyncResult` if any item is async. |
| `Result.allCatching(...items)` | Like `all`, but exceptions become failures. |

Without `transform`, a caught `Error` is kept as is and any other thrown value is wrapped in `new Error("Non-Error exception", { cause })`.

```ts
Result.try(() => JSON.parse("{")).ok; // false

const parsed = Result.try(
  () => JSON.parse("{"),
  () => "BadJson" as const,
);
parsed.error; // "BadJson"

Result.all(parsePort("1"), parsePort("2")).value; // [1, 2]
Result.all(parsePort("1"), parsePort("x")).error; // "NotANumber"
```

Guards: `Result.isResult(value)`, `Result.isAsyncResult(value)`. For tests, `Result.assertOk(result)` and `Result.assertError(result)` throw if the outcome is wrong and narrow the type otherwise.

## Transforming

Each method returns a new Result. Methods that act on one side pass the other side through unchanged.

```ts
parsePort("80").map(n => n * 2).value;              // 160
parsePort("0").map(n => n * 2).error;               // "OutOfRange"
parsePort("x").mapError(e => `bad port: ${e}`).error; // "bad port: NotANumber"
parsePort("x").recover(() => 3000).value;           // 3000

// A callback that returns a Result is flattened, and its errors join the union.
parsePort("80")
  .map(n => (n > 1024 ? Result.ok(n) : Result.error("Privileged")))
  .error; // "Privileged"
```

`map` and `recover` accept a plain value, a Result, an AsyncResult, a generator function or an async function. An async callback turns the outcome into an `AsyncResult`. `flatMap` is the strict form: its callback must return a synchronous Result.

Callbacks passed to `map`, `recover`, `fold`, `onSuccess` and `onFailure` are not guarded. If one throws, the exception propagates. Use `mapCatching` or `recoverCatching` to turn the exception into a failure instead.

## Reading values

```ts
parsePort("x").getOrDefault(3000);                          // 3000
parsePort("x").getOrElse(e => e.length);                    // 10
parsePort("x").getOrNull();                                 // null
parsePort("x").fold(n => `port ${n}`, e => `error ${e}`);  // "error NotANumber"
parsePort("x").toString();                                  // "Result.error(NotANumber)"
parsePort("x").getOrThrow();                                // throws "NotANumber"
```

`getOrThrow` throws the stored error itself, not a `Panic`.

## Matching errors

On a narrowed failure, `match()` returns a builder. `when` accepts literal values or error classes, which are compared with `instanceof`. `run()` is only callable once every case is handled, either by `when` or by `else`. If no case matches at runtime, it throws `NonExhaustiveError`.

```ts
const result = parsePort("x");
if (!result.ok) {
  const message = result
    .match()
    .when("NotANumber", () => "digits only")
    .when("OutOfRange", () => "1 to 65535")
    .run();
  // "digits only"
}
```

## Result.gen

`Result.gen` runs a generator right away. Each `yield*` on a Result unwraps the value, or ends the run with that failure. Usually the generator returns a plain value (`return x`), which becomes `Result.ok(x)`. Returning a Result or AsyncResult also works: it is passed through as is, not nested, so `return Result.ok(x)` gives the same outcome as `return x`. Return `Result.error(e)` to fail at the end. The error type is the union of every delegated failure and any returned failure.

```ts
const sum = Result.gen(function* () {
  const a = yield* parsePort("80");
  const b = yield* parsePort("0");
  return a + b;
});
sum.error; // "OutOfRange"
```

With an `async function*`, `Result.gen` returns an `AsyncResult`, and `yield*` also unwraps AsyncResults. A Modus error can be delegated directly: `yield* new Denied()` ends the run with that error.

```ts
class Missing extends TaggedError("Missing")<{ id: string; message: string }> {}
class Denied extends TaggedError("Denied") {}

async function loadUser(id: string): Promise<Result<{ name: string }, Missing>> {
  return id === "1"
    ? Result.ok({ name: "Ada" })
    : Result.error(new Missing({ id, message: `No user ${id}` }));
}

const greeting = await Result.gen(async function* () {
  const user = yield* Result.fromAsync(loadUser("2"));
  if (user.name === "root") yield* new Denied();
  return `Hello ${user.name}`;
});
// greeting.error is a Missing with message "No user 2"
```

`Result.gen(this, function* () { ... })` binds `this`. Exceptions thrown inside the generator propagate. `Result.genCatching(fn, transform?)` turns them into failures. More in [Generator composition](/guides/results/).

## AsyncResult

`AsyncResult<Value, Err>` extends `Promise<Result<Value, Err>>`. Await it to get a Result, or chain on it directly. It has `map`, `mapCatching`, `mapError`, `recover`, `recoverCatching`, `flatMap`, `onSuccess` and `onFailure`, which return AsyncResults, and `getOrDefault`, `getOrElse`, `getOrNull`, `errorOrNull`, `getOrThrow` and `fold`, which return promises.

```ts
const name = await Result.fromAsync(loadUser("1"))
  .map(user => user.name)
  .getOrDefault("anon");
// "Ada"

const fetched = await Result.try(async () => {
  throw new Error("offline");
});
fetched.ok; // false
fetched.error?.message; // "offline"
```

## TaggedError

`TaggedError(tag)` returns a native `Error` subclass whose `_tag` and `name` both equal `tag`. The type argument declares readonly payload fields. Declare `message` and `cause` to populate the native Error fields. `_tag`, `name`, `match` and `toJSON` are reserved keys.

```ts
const denied = new Denied();
denied._tag;               // "Denied"
denied instanceof Error;   // true

Missing.is(new Missing({ id: "1", message: "" })); // true
TaggedError.is(new Error());                       // false

function describe(error: Missing | Denied) {
  return error.match({
    Missing: e => e.message,
    Denied: () => "Access denied",
  });
}
```

`error.match(handlers)` needs a handler for every tag in the union and narrows each handler's argument. `toJSON()` returns the payload with `name`, `message`, `stack` and `cause`.

## Panic and isPanic

`Panic` marks a defect: a callback threw where Modus expected it to return. Modus raises it at guarded boundaries such as `TaggedError.match` handlers and callbacks in modules like `Bool.match` and `Str`. The original thrown value is kept in `cause`, and an existing `Panic` is rethrown unchanged. `Result` methods do not raise panics.

```ts
try {
  denied.match({
    Denied: () => {
      throw new Error("handler bug");
    },
  });
} catch (error) {
  if (isPanic(error)) console.error(error.message, error.cause);
  // "Handler for Denied failed", Error("handler bug")
  throw error;
}
```

`isPanic(value)` is the same check as `Panic.is(value)`. A panic has `_tag: "Panic"` and `name: "Panic"`.

## Method reference

Instance methods on `Result`. `AsyncResult` has the same methods except `match`, `mapAsync` and `toString`, and returns promises or AsyncResults.

| Method | On success | On failure |
| --- | --- | --- |
| `map(fn)` | Result of `fn(value)`, flattened | Unchanged |
| `mapAsync(fn)` | `AsyncResult` of `fn(value)` | `AsyncResult` with the error |
| `mapCatching(fn, transform?)` | Like `map`, exceptions become failures | Unchanged |
| `flatMap(fn)` | Result returned by `fn(value)` | Unchanged |
| `mapError(fn)` | Unchanged | Failure with `fn(error)` |
| `recover(fn)` | Unchanged | Result of `fn(error)`, flattened |
| `recoverCatching(fn, transform?)` | Unchanged | Like `recover`, exceptions become failures |
| `onSuccess(fn)` | Runs `fn(value)`, returns the same outcome | Unchanged |
| `onFailure(fn)` | Unchanged | Runs `fn(error)`, returns the same outcome |
| `fold(onOk, onError)` | `onOk(value)` | `onError(error)` |
| `match()` | Not callable | Error matcher builder |
| `getOrDefault(fallback)` | Value | `fallback` |
| `getOrElse(fn)` | Value | `fn(error)` |
| `getOrNull()` | Value | `null` |
| `errorOrNull()` | `null` | Error |
| `getOrThrow()` | Value | Throws the error |
| `toString()` | `"Result.ok(value)"` | `"Result.error(error)"` |

An async callback passed to `map`, `recover`, `onSuccess`, `onFailure`, `getOrElse` or `fold` makes the return value async.
