---
title: Mental model
description: Write a function once, return its failures as values, and decide what they mean where the function is called.
---

A command-line importer and a checkout page both need to read a quantity. They agree on what counts as a valid number. They disagree on what to do when someone types `"two"`: the importer adds a line to its error report, and the checkout page shows a hint next to the field.

That disagreement shows where to split the code. **Write the logic once. Decide what a failure means at each place that calls it.**

Modus uses [better-result](https://github.com/dmmulroy/better-result) for this. A `Result<T, E>` is either a success (`Ok`) holding a value of type `T`, or a failure (`Err`) holding an error of type `E`.

## Functions return outcomes

A shop puts the quantity in its cart links: `https://shop.example/cart?sku=TEE-01&qty=2`. Reading it takes two steps that can fail. The link might not be a valid URL, and `qty` might not be a number.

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
// (link: string) => Result<number, Url.ParseError | Num.ParseError>
```

`Url.UrlParams.get` cannot fail. It returns `undefined` for a missing key, so `?? "1"` supplies a default. The other two steps return Results, and `yield*` stops at the first failure.

`readQuantity` is an ordinary function, and each call returns one finished outcome. `Result.gen` runs immediately, so reading the result twice doesn't parse the link twice. Because failures are values, a list of links gives you a list of outcomes rather than an exception halfway through:

```ts
const outcomes = [
  "https://shop.example/cart?sku=TEE-01&qty=2",
  "https://shop.example/cart?sku=MUG-07",
  "https://shop.example/cart?qty=two",
  "shop.example/cart?qty=2",
].map(readQuantity);
// Ok(2), Ok(1), Err(Num.ParseError), Err(Url.ParseError)
```

The importer can now report every bad line, or stop at the first one. That choice belongs to the importer, not to `readQuantity`.

## What a Result contains

The fields you read form a discriminated union. Without the methods, a Result looks like this:

```ts
type Outcome<T, E> =
  | { readonly status: "ok"; readonly value: T }
  | { readonly status: "error"; readonly error: E };
```

TypeScript only lets you read `value` or `error` after you check which case you have.

## Expected failures are values

Return a typed error when the caller can do something useful about it. A malformed file can be uploaded again, an expired session can sign in again, and a busy service can be retried.

The same absence can mean different things to different callers. [Obj.get](/api/obj/#get) returns `undefined` for a missing key. A settings screen can fall back to a default. An importer that requires the key can give the absence a name:

```ts
import { Num, Obj, Result, TaggedError } from "modus.ts";

class MissingQuantity extends TaggedError("MissingQuantity")<{
  message: string;
}> {}

const importRow = (row: Record<string, string>) =>
  Result.gen(function* () {
    const raw = Obj.get(row, "quantity");
    if (raw === undefined) {
      return Result.err(new MissingQuantity({ message: "Add a quantity column" }));
    }
    const quantity = yield* Num.parseInteger(raw);
    return Result.ok({ quantity });
  });

importRow({});                    // Err(MissingQuantity)
importRow({ quantity: "two" });   // Err(Num.ParseError)
importRow({ quantity: "0" });     // Ok({ quantity: 0 })
```

:::tip[Design errors for the caller]
For each failure, ask what the caller would do next. If two failures lead to different actions, give them different error types. Use plain return values for transformations that cannot fail, and `undefined` for lookups that may find nothing.
:::

## Transform one side

Most methods work on one side of a Result and pass the other side through unchanged.

| Method | Runs on | Use it to |
| --- | --- | --- |
| `map` | Success | Transform the value with a function that cannot fail. |
| `andThen` | Success | Continue with another step that returns a Result. Errors from both steps are kept. |
| `mapError` | Failure | Translate an error into the caller's terms. |
| `tryRecover` | Failure | Try to recover with another Result. |
| `tap`, `tapError` | One side | Look at the value or error, for example to log it, without changing the Result. |
| `match` | Both | Turn either outcome into one final value. |

## Decide at the edges

An *edge* is the place where a Result leaves your logic: an HTTP handler, a CLI command, a UI component. That is where a failure becomes a status code, a printed message or a red field. Keep the Result intact until you get there.

```ts
import { Num, Result } from "modus.ts";

const quantityHint = (result: Result<number, Num.ParseError>) =>
  result.match({
    ok: quantity => `Quantity: ${quantity}`,
    err: () => "Enter a whole number",
  });

quantityHint(Num.parseInteger("42")); // "Quantity: 42"
quantityHint(Num.parseInteger("?"));  // "Enter a whole number"
```

[Narrowing and matching](/guides/narrowing/) shows how to handle several error types at an edge.

## Bugs are not Results

A Result is for failures you expect. A bug, such as a callback that throws or a broken invariant, is not something a caller can handle. Modus reports it as a `Panic`, which wraps the original exception and is kept out of the Result's error type.

```ts
import { isPanic, Result } from "modus.ts";

try {
  Result.ok(2).map(() => {
    throw new Error("Broken invariant");
  });
} catch (cause) {
  if (!isPanic(cause)) throw cause;
  console.error(cause.cause); // Report the bug at the edge of the application.
}
```

Fix panics; don't handle them. If you widened every error type to `E | unknown` to make room for bugs, callers could no longer tell which failures they are meant to handle.

Next, [Result basics](/guides/result-basics/) builds a quantity field one step at a time.
