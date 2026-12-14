---
title: Narrowing and matching
description: Check which case a Result holds, turn both cases into one value with match, and handle each error type separately.
---

When a Result reaches an edge of your application, you have two choices. You can check whether it succeeded and branch on that, or you can turn both cases into one value with `match`. Either way, the code that produced the Result doesn't need to know which you chose.

## Check the status

Every Result has a `status` field that is `"ok"` or `"error"`. TypeScript narrows the type in each branch:

```ts
import { Num, Result } from "modus-ts";

function describe(result: Result<number, Num.ParseError>) {
  if (result.status === "ok") {
    return `${result.value} items`; // result.value is a number
  }
  return result.error.message;      // result.error is a Num.ParseError
}

describe(Num.parseInteger("42")); // "42 items"
```

`status` is a plain field, so it also survives `JSON.stringify`.

## Use a guard

Methods and static functions do the same check. Pick whichever reads better at the call site:

```ts
import { Num, Result } from "modus-ts";

const result = Num.parseInteger("42");

if (result.isOk()) console.log(result.value);
if (result.isErr()) console.error(result.error.message);

// The same checks as static functions
if (Result.isOk(result)) console.log(result.value);
if (Result.isError(result)) console.error(result.error.message);
```

Note the names: the method is `isErr()`, while the static function is `Result.isError`.

:::tip[Guard or match?]
Use a guard for an early return, when only one case needs special handling. When both cases produce a value, use `match`: it is a single expression, and you can't forget a case.
:::

## Match both cases

Use `match` when both cases should produce the same kind of value. A form field, for example, always needs a label:

```ts
import { Num, Result } from "modus-ts";

const label = Num.parseInteger("42").match({
  ok: n => `Quantity: ${n}`,
  err: () => "Enter a whole number",
});
// "Quantity: 42"
```

`Result.match` takes the Result as an argument instead. Called with only the handlers, it returns a reusable function, which is handy with `map`:

```ts
const toLabel = Result.match({
  ok: (n: number) => `Quantity: ${n}`,
  err: (_: Num.ParseError) => "Enter a whole number",
});

["3", "x"].map(Num.parseInteger).map(toLabel);
// ["Quantity: 3", "Enter a whole number"]
```

## Match each error type

An HTTP handler for a signup form has two questions to answer. Did the request succeed? If not, what should the client fix? Here the body must be JSON, and the JSON must match a schema:

```ts
import { Json, Result, Schema } from "modus-ts";
import { z } from "zod";

const Signup = z.object({
  email: z.email(),
  seats: z.number().int().positive(),
});

const readSignup = (body: string) =>
  Result.gen(function* () {
    const data = yield* Json.parse(body);
    const signup = yield* Schema.parse(Signup, data);
    return Result.ok(signup);
  });

const respond = (body: string) =>
  readSignup(body).match({
    ok: signup => Response.json(signup, { status: 201 }),
    err: error => error.match({
      "Json.JsonError": () =>
        Response.json({ message: "The request body must be JSON" }, { status: 400 }),
      SchemaError: e =>
        Response.json({ message: e.message }, { status: 422 }),
      AsyncSchemaError: () =>
        new Response(null, { status: 500 }),
    }),
  });

respond('{"email":"ana@example.com","seats":3}').status; // 201
respond("{").status;                                     // 400
respond('{"email":"ana","seats":0}').status;             // 422
```

The inner `match` is exhaustive. You have to handle every error in the union, and TypeScript complains if you miss one. That's why `AsyncSchemaError` is here: `Schema.parse` returns it if someone later adds an async check to the schema. That would be a bug in our code, not the client's, so it becomes a 500.

The same `readSignup` can serve a CLI or a background job. Only `respond` knows about HTTP.

:::caution[Handlers must not throw]
If a `match` handler throws, Modus raises a `Panic`. If a step can fail in an expected way, compose it with [Result.gen](/guides/results/) first and match the final outcome.
:::
