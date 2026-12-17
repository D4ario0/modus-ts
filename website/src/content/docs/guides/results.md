---
title: Composing steps
description: Write several fallible steps in order with Result.gen and yield*, including async steps that return AsyncResult.
---

[Errors as values](/guides/errors-as-values/) chained steps with `map` and `flatMap`. That works for short chains, but each step adds a callback, and a step that needs two earlier values forces nesting. `Result.gen` writes the same steps as straight-line code:

- `yield*` on a success gives you the value inside it.
- `yield*` on a failure stops the generator, and that failure becomes the result.
- The return value becomes the success. Returning a Result passes it through as is.
- TypeScript infers the error type as the union of every error you yielded.

For the full list of factories and methods, see the [Result reference](/api/result/).

## Synchronous steps

This is `readQuantity` from the previous page, using the same `parseLink`, `BadLink` and `TooFew`:

```ts
import { Num, Result } from "modus.ts";

const readQuantity = (link: string) =>
  Result.gen(function* () {
    const url = yield* parseLink(link);
    const quantity = yield* Num.parseInteger(url.searchParams.get("qty") ?? "1");
    if (quantity < 1) {
      yield* new TooFew({ quantity, message: "Order at least one item" });
    }
    return quantity;
  });
// (link: string) => Result<number, BadLink | Num.ParseError | TooFew>
```

Plain and fallible steps mix freely. `searchParams.get` cannot fail, so it needs no `yield*`. If `parseLink` fails, nothing after it runs.

A `TaggedError` instance can be yielded directly, which reads like a guard clause. `yield* new TooFew(...)` does the same as `yield* Result.error(new TooFew(...))`.

`Result.gen` runs immediately and returns a finished Result. Calling `readQuantity` twice parses the link twice; reading one returned Result twice does not.

## Define a function

When the whole function is one `Result.gen`, `Result.fn` removes the wrapper. It takes the generator body, so the parameters sit on the function and the types are inferred from them:

```ts
import { Num, Result } from "modus.ts";

const readQuantity = Result.fn("readQuantity")(function* (link: string) {
  const url = yield* parseLink(link);
  const quantity = yield* Num.parseInteger(url.searchParams.get("qty") ?? "1");
  if (quantity < 1) {
    yield* new TooFew({ quantity, message: "Order at least one item" });
  }
  return quantity;
});
// (link: string) => Result<number, BadLink | Num.ParseError | TooFew>
```

This is the same function as the `Result.gen` version above. Each call runs the body from the start. A synchronous generator returns a `Result` and an `async function*` returns an `AsyncResult`.

The name becomes the function's `name`, which helps in stack traces and logs. Inside the body, `this.name` gives the same string, so an error message can say where it came from. Leave the name out and the generator's own name is used:

```ts
const half = Result.fn(function* half(n: number) {
  return n / 2;
}); // half.name === "half"
```

The body must be a `function*`, not an arrow function, because `this` carries the name. `this` holds only `name`. To bind a class instance, use `Result.gen(this, ...)` or `Service`.

## Validate external data

[Json.parse](/api/json/#parse) returns `unknown`, because JSON can hold anything. Pass it to [Schema.parse](/api/schema/#parse) to check its shape with any Standard Schema library, such as Zod:

```ts
import { Json, Result, Schema } from "modus.ts";
import { z } from "zod";

const Config = z.object({ port: z.number().int().min(1).max(65535) });

const readConfig = (text: string) =>
  Result.gen(function* () {
    const raw = yield* Json.parse(text);
    return yield* Schema.parse(Config, raw);
  });

readConfig('{"port":8080}'); // success, { port: 8080 }
// Result<{ port: number }, Json.JsonError | Schema.SchemaError | Schema.AsyncSchemaError | Schema.ValidatorError>
```

## Asynchronous steps

Use an `async function*` when a step returns an `AsyncResult`. `Result.gen` then returns an `AsyncResult`, which you `await` like a promise. `Result.try` with an async callback produces an `AsyncResult`, and a rejection becomes a failure:

```ts
import { Result, TaggedError } from "modus.ts";

class FetchFailed extends TaggedError("FetchFailed")<{ cause: unknown; message: string }> {}

const loadConfig = (url: string) =>
  Result.gen(async function* () {
    const response = yield* Result.try(
      () => fetch(url),
      cause => new FetchFailed({ cause, message: `Cannot reach ${url}` }),
    );
    const text = yield* Result.try(
      () => response.text(),
      cause => new FetchFailed({ cause, message: "Cannot read the body" }),
    );
    return yield* readConfig(text);
  });

const config = await loadConfig("https://example.com/config.json");
if (!config.ok) console.error(config.error._tag);
```

`yield*` works on both `Result` and `AsyncResult` inside an async generator, so synchronous steps like `readConfig` need no changes. You can also `await` ordinary promises in the body.

## Cleanup

When a failure stops the generator early, `Result.gen` closes it, so `finally` blocks run:

```ts
import { Num, Result } from "modus.ts";

let closed = false;
const result = Result.gen(function* () {
  try {
    return yield* Num.parseInteger("invalid");
  } finally {
    closed = true;
  }
});

console.log(result.ok, closed); // false true
```

`Result.gen` does not catch exceptions. If the body throws, the exception propagates. Wrap throwing calls with `Result.try`, or use `Result.genCatching` to turn any exception from the body into a failure.

## Collapse an error union

Keep separate error types while callers handle them differently. When a caller only needs to know that the import failed, wrap the union in one error with `mapError` and keep the original as `cause` for logs:

```ts
import { Num, TaggedError } from "modus.ts";

class ImportFailed extends TaggedError("ImportFailed")<{
  cause: BadLink | Num.ParseError | TooFew;
  message: string;
}> {}

const imported = readQuantity("https://shop.example/cart?qty=two")
  .mapError(cause => new ImportFailed({ cause, message: "Cannot import this cart" }));
// failure, ImportFailed with the Num.ParseError as its cause
```

:::tip[Name your steps]
Give each validation or external call a named function. Someone reading the generator should be able to follow the workflow without opening each step.
:::
