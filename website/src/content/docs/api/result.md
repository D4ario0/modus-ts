---
title: Result
description: Create, transform, and handle successes and recoverable errors. Identify runtime defects with isPanic.
---

```ts
import { Result } from "modus.ts";
```

`Result<T, E>` holds one of two outcomes. An `Ok` has `status: "ok"` and a `value` of type `T`. An `Err` has `status: "error"` and an `error` of type `E`. `Result` is both a TypeScript type and a runtime object with the functions below.

Modus re-exports [better-result](https://github.com/dmmulroy/better-result). Both `modus.ts` and `modus.ts/result` export the same `Result`, `TaggedError`, `Panic` and `isPanic`, so there is nothing else to install or set up.

## Create and read a Result

Return `Result.ok(value)` for success and `Result.err(error)` for a failure the caller can handle. A Result is a finished outcome: reading it again never re-runs the function that produced it.

```ts
import { Result } from "modus.ts/result";

function firstLine(text: string): Result<string, "empty"> {
  if (text.length === 0) return Result.err("empty");
  return Result.ok(text.split("\n")[0]!);
}

const heading = firstLine("Ada\nLin").match({
  ok: line => line,
  err: () => "(empty file)",
});
// "Ada"
```

`match` handles both cases in one expression. To branch with `if` instead, the guards `isOk()` and `isErr()` narrow the type, as do the static `Result.isOk(line)` and `Result.isError(line)`.

## Transform and handle outcomes

Use `map` when the next step returns a plain value, and `andThen` when it returns another Result. Both skip their callback if the Result is already an `Err`.

```ts
import { Num } from "modus.ts";
import { Url } from "@modus.ts/http";

const describe = (link: string) =>
  Url.parse(link)
    .map(url => url.searchParams.get("qty") ?? "1")
    .andThen(qty => Num.parseInteger(qty))
    .match({
      ok: count => `Quantity: ${count}`,
      err: error => error.message,
    });

describe("https://shop.example/cart?qty=3");   // "Quantity: 3"
describe("https://shop.example/cart?qty=two"); // "Expected a safe decimal integer"
```

| Method | On success | On failure |
| --- | --- | --- |
| `map(fn)` | Wrap the returned value in `Ok` | Keep the error |
| `andThen(fn)` | Return the callback’s Result | Keep the error |
| `mapError(fn)` | Keep the value | Wrap the returned error in `Err` |
| `tryRecover(fn)` | Keep the value | Return the callback’s Result |
| `tap(fn)`, `tapError(fn)`, `tapBoth({ ok, err })` | Run the selected success observer, if any | Run the selected failure observer, if any |
| `match({ ok, err })` | Return `ok(value)` | Return `err(error)` |
| `unwrapOr(defaultValue)` | Return the value | Return the default |
| `unwrap()` | Return the value | Throw a `Panic` |

Observers (`tap` and friends) never change the outcome. For callbacks that return promises, use and `await` `andThenAsync`, `tryRecoverAsync`, `tapAsync`, `tapErrorAsync` or `tapBothAsync`. Passing an async function to `map` puts a promise inside the success value, which is rarely what you want.

## TaggedError

Every Modus error has a literal `_tag`, so callers can tell failures apart even when several steps contribute to one error union. Define your own errors the same way.

```ts
import { Num, Result, TaggedError } from "modus.ts";

class InvalidQuantity extends TaggedError("InvalidQuantity")<{
  quantity: number;
  message: string;
}> {}

const quantity = (text: string) =>
  Result.gen(function* () {
    const n = yield* Num.parseInteger(text);
    if (n <= 0) {
      return Result.err(new InvalidQuantity({ quantity: n, message: "Must be positive" }));
    }
    return Result.ok(n);
  });

const message = quantity("0").match({
  ok: n => `${n} items`,
  err: error => error._tag === "InvalidQuantity"
    ? `Rejected ${error.quantity}` // error is narrowed to InvalidQuantity
    : error.message,
});
// "Rejected 0"
```

See [Narrowing and matching](/guides/narrowing/) for handling every case.

## Compose multiple steps

`Result.gen` runs a generator immediately. Each `yield*` unwraps a success or ends the workflow with the first error, and the generator must return a Result. For a promise of a Result, use `yield* Result.await(promise)` inside an async generator and `await` the whole workflow. [Generator composition](/guides/results/) covers async steps and cleanup.

When you have many independent Results, decide whether one failure should reject the whole batch:

```ts
import { Num, Result } from "modus.ts";

const rows = ["12", "two", "3"].map(text => Num.parseInteger(text));
const batch = Result.all(rows); // Err for "two"
const [values, errors] = Result.partition(rows);
console.log(values, errors.length); // [12, 3] 1
```

- `Result.all` returns every value in input order, or the first error. Note that all three parses above have already run by the time `all` sees them.
- `Result.partition` keeps both lists, so you can report every failure. The async variants `Result.allAsync` and `Result.partitionAsync` await inputs concurrently. A rejected promise raises a panic.
- `Result.flatten` removes one layer from a nested Result. For example, `Result.flatten(Result.ok(Result.err("missing")))` returns `Err("missing")`.

## Convert expected exceptions

Wrap code that throws with `Result.try` when one particular exception is an expected outcome. Use `Result.tryPromise` for a promise that can reject. The `catch` callback decides which error goes into the Result, and can rethrow anything it doesn't recognize.

```ts
import { Result } from "modus.ts/result";

const decode = (text: string) => Result.try({
  try: () => decodeURIComponent(text),
  catch: cause => {
    if (cause instanceof URIError) return cause;
    throw cause;
  },
});

decode("a%20b").unwrapOr(""); // "a b"
decode("%").isErr();          // true
```

## Panic and isPanic

A `map` callback that throws, a throw inside a generator, and `unwrap()` on an `Err` all raise a `Panic`. A panic is a bug, so it skips `match` and `mapError` entirely. At the edge of your application, use `isPanic` to read the original cause before reporting or rethrowing it.

```ts
import { Result, isPanic } from "modus.ts/result";

try {
  Result.ok(1).map(() => { throw new Error("Broken calculation"); });
} catch (error) {
  if (isPanic(error)) console.error(error.cause);
  throw error;
}
```

## Serialization

A Result that goes through `JSON.stringify` and back comes out as a plain object without methods. To send Results over the network or store them, use `Result.codec({ serialize, deserialize })`. Each direction takes an `{ ok, err }` pair of Standard Schema validators, one per payload. Both `codec.serialize(result)` and `codec.deserialize(wire)` return a Result themselves, so keep a failed conversion apart from a valid payload that happens to describe an `Err`.
