---
title: Narrowing and matching
description: Check which case a Result holds, fold both cases into one value, and handle each error type separately.
---

When a Result reaches the code that decides what it means, you take it apart. This page lists the ways to do that. The examples use `Num.parseInteger`, which returns `Result<number, Num.ParseError>`.

## Narrow with `ok`

Every Result has a boolean `ok` field. TypeScript narrows `value` and `error` in each branch:

```ts
import { Num, Result } from "modus.ts";

function describe(result: Result<number, Num.ParseError>) {
  if (result.ok) {
    return `${result.value} items`; // result.value is a number
  }
  return result.error.message;      // result.error is a Num.ParseError
}

describe(Num.parseInteger("42")); // "42 items"
```

Before narrowing, `value` and `error` are typed as possibly `undefined`. Use this form for early returns, when only one case needs special handling.

## Fold both cases

`fold` takes one callback for success and one for failure, and returns whichever runs. Use it when both cases produce the same kind of value:

```ts
const label = Num.parseInteger("42").fold(
  quantity => `Quantity: ${quantity}`,
  () => "Enter a whole number",
);
// "Quantity: 42"
```

When the failure only needs a fallback value, `getOrDefault` and `getOrElse` are shorter:

```ts
Num.parseInteger("x").getOrDefault(1);          // 1
Num.parseInteger("x").getOrElse(error => 0);    // 0
```

## Match each tagged error

Errors created with `TaggedError` have a `match` method that takes one handler per `_tag`. It is exhaustive: TypeScript rejects the call if a tag in the union has no handler. An HTTP handler for a signup form:

```ts
import { Json, Result, Schema } from "modus.ts";
import { z } from "zod";

const Signup = z.object({
  email: z.email(),
  seats: z.number().int().positive(),
});

const readSignup = (body: string) =>
  Result.gen(function* () {
    const data = yield* Json.parse(body);
    return yield* Schema.parse(Signup, data);
  });

function respond(body: string): Response {
  const signup = readSignup(body);
  if (signup.ok) return Response.json(signup.value, { status: 201 });

  return signup.error.match({
    "Json.JsonError": () =>
      Response.json({ message: "The request body must be JSON" }, { status: 400 }),
    SchemaError: error =>
      Response.json({ message: error.message }, { status: 422 }),
    AsyncSchemaError: () => new Response(null, { status: 500 }),
    ValidatorError: () => new Response(null, { status: 500 }),
  });
}

respond('{"email":"ana@example.com","seats":3}').status; // 201
respond("{").status;                                     // 400
respond('{"email":"ana","seats":0}').status;             // 422
```

`AsyncSchemaError` and `ValidatorError` mean the schema itself is wrong (it went async, or it threw). That is our bug, not the client's, so both become a 500. The same `readSignup` can serve a CLI or a background job; only `respond` knows about HTTP.

To build a reusable handler instead, `Match.match(handlers)` returns a function that takes the error.

## Match errors that are not tagged

For string literals or plain error classes, call `match()` on a failed Result. It takes no arguments, is only available after narrowing to the failure case, and returns a builder. `when` registers a case by literal value or by class, `else` handles the rest, and `run` evaluates it:

```ts
import { Num, Result } from "modus.ts";

function requirePositive(count: number): Result<number, "NotPositive"> {
  return count > 0 ? Result.ok(count) : Result.error("NotPositive");
}

const quantity = Num.parseInteger("0").flatMap(requirePositive);
if (!quantity.ok) {
  const hint = quantity
    .match()
    .when("NotPositive", () => "Order at least one item")
    .else(error => error.message)
    .run();
  // "Order at least one item"
}
```

`run` only typechecks once every case is covered, by `when` cases or by `else`.

:::caution[Handlers must not throw]
If a tagged error's `match` handler throws, Modus throws a `Panic`. If a step can fail in an expected way, compose it with [Result.gen](/guides/results/) first and handle the final outcome.
:::
