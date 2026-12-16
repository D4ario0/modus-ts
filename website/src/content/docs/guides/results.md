---
title: Generator composition
description: Write several fallible steps in order with Result.gen and yield*, and let TypeScript collect the errors.
---

In [Result basics](/guides/result-basics/) we chained two steps with `andThen`. That works for short chains, but each extra step adds a callback and another level of nesting. `Result.gen` lets you write the same steps as straight-line code:

- `yield*` on an `Ok` gives you the value inside it.
- `yield*` on an `Err` stops the generator, and that error becomes the result.
- TypeScript infers the error type as the union of every error you yielded.

For the full list of constructors and methods, see the [Result reference](/api/result/).

## Synchronous steps

This function reads the quantity from a cart link such as `https://shop.example/cart?sku=TEE-01&qty=2`:

```ts
import { Num, Result } from "modus.ts";
import { Url } from "@modus.ts/http";

const readQuantity = (link: string) =>
  Result.gen(function* () {
    const url = yield* Url.parse(link);
    const qty = Url.UrlParams.get(url.searchParams, "qty") ?? "1";
    const quantity = yield* Num.parseInteger(qty);
    return Result.ok(quantity);
  });

const quantity = readQuantity("https://shop.example/cart?sku=TEE-01&qty=2");
// Result<number, Url.ParseError | Num.ParseError>

quantity.match({
  ok: count => console.log(count), // 2
  err: error => console.error(error._tag, error.message),
});
```

Mix fallible and plain steps freely. `Url.UrlParams.get` returns a string or `undefined`, so it needs no `yield*`. If `Url.parse` fails, nothing after it runs.

Always return a Result from the generator, usually `Result.ok(value)` or `Result.err(error)`. Returning a bare value is a bug and raises a `Panic`.

### Validate external data

[Json.parse](/api/json/#parse) returns `unknown`, because JSON can hold anything. Pass it to [Schema.parse](/api/schema/#parse) to check its shape with any Standard Schema library, such as Zod:

```ts
import { Json, Result, Schema } from "modus.ts";
import { z } from "zod";

const Config = z.object({ port: z.number().int().min(1).max(65535) });

const config = Result.gen(function* () {
  const raw = yield* Json.parse('{"port":8080}');
  const settings = yield* Schema.parse(Config, raw);
  return Result.ok(settings);
});

// Ok({ port: 8080 })
```

## Yield your own errors

Sometimes a value is well formed but breaks a business rule. Say a team plan allows at most 50 seats. A `TaggedError` can be yielded directly, which reads like a guard clause:

```ts
import { Num, Result, TaggedError } from "modus.ts";

class SeatLimit extends TaggedError("SeatLimit")<{
  seats: number;
  message: string;
}> {}

const readSeats = (text: string) =>
  Result.gen(function* () {
    const seats = yield* Num.parseInteger(text);
    if (seats > 50) {
      yield* new SeatLimit({ seats, message: "Team plans include up to 50 seats" });
    }
    return Result.ok(seats);
  });

readSeats("two"); // Err(Num.ParseError)
readSeats("80");  // Err(SeatLimit)
readSeats("12");  // Ok(12)
```

`yield* error` does the same as `yield* Result.err(error)`. Callers can tell the two failures apart by `error._tag`, and a `SeatLimit` carries the rejected number for the error message.

## Asynchronous steps

For steps that return `Promise<Result<T, E>>`, use an async generator. Wrap each promise in `Result.await`, then `await` the whole workflow:

```ts
import { Base64, Mac, Result } from "modus.ts";

const signed = await Result.gen(async function* () {
  const key = yield* Result.await(Mac.generateKey());
  const payload = "order=1042&total=59.90";
  const tag = yield* Result.await(Mac.sign(payload, key));
  const verified = yield* Result.await(Mac.verify(payload, tag, key));
  return Result.ok({ tag: Base64.encodeUrl(tag), verified });
});

// Ok({ tag: "…", verified: true })
```

Write `yield* Result.await(step())`, not `yield* await step()`. `Result.await` makes the promise yieldable and keeps its error type.

## Cleanup

When an error stops the generator early, `Result.gen` still closes it properly, so `finally` blocks run:

```ts
import { Num, Result } from "modus.ts";

let closed = false;
const result = Result.gen(function* () {
  try {
    const count = yield* Num.parseInteger("invalid");
    return Result.ok(count);
  } finally {
    closed = true;
  }
});

console.log(result.isErr(), closed); // true true
```

Resources declared with `using` or `await using` are disposed the same way. If the generator body or the cleanup code throws, the workflow raises a `Panic`. Keep expected failures in the Result.

## Collapse an error union

Keep separate error types while callers handle them differently. When a caller only needs to know that the import failed, wrap the whole union in one error with `mapError`, and keep the original as `cause` for logs:

```ts
import { Num, Result, TaggedError } from "modus.ts";
import { Url } from "@modus.ts/http";

class ImportFailed extends TaggedError("ImportFailed")<{
  cause: Url.ParseError | Num.ParseError;
  message: string;
}> {}

const imported = readQuantity("https://shop.example/cart?qty=two")
  .mapError(cause => new ImportFailed({ cause, message: "Cannot import this cart" }));

// Err(ImportFailed), with the Num.ParseError as its cause
```

:::tip[Name your steps]
Give each validation or external call a named function. Someone reading the generator should be able to follow the workflow without opening each step.
:::
