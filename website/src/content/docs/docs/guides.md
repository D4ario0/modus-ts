---
title: Why Modus?
description: The gap Modus fills in TypeScript, the idea it borrows from Effect, and how to adopt it one function at a time.
---

Modus is a standard library for the everyday work TypeScript leaves to you: parsing JSON and CSV, handling numbers and dates, reading streams, calling APIs. It follows one rule throughout: **if a function can fail, the failure is part of its return type.**

## The problem

Here is a common line of TypeScript:

```ts
const orders: Order[] = JSON.parse(text);
```

It compiles, but it can go wrong in two ways that the types don't show:

- If `text` isn't valid JSON, `JSON.parse` **throws**. Nothing in the signature warns you.
- If `text` is valid JSON with the wrong shape, such as `{"error":"try again"}`, `orders` is not an array at all. `JSON.parse` returns `any`, so TypeScript believes the annotation.

Every project runs into this, and every library handles failure its own way. Some throw, some return `undefined`, and some return a validation report. Putting three of them together means writing glue code to translate between them.

## The Modus approach

In Modus, a function that can fail returns a `Result`: either the value or a typed error. A function that can't fail returns a plain value. Every module works this way, so any two steps fit together without glue code.

Results come from [better-result](https://github.com/dmmulroy/better-result), a small, independent library, rather than from a format Modus invented.

## One function at a time

Here is the same order reader written with Modus, using a Zod schema you might already have:

```ts
import { Json, Result, Schema } from "modus-ts";
import { z } from "zod";

const Order = z.object({ id: z.string(), quantity: z.number().int().positive() });

function readOrders(text: string) {
  return Result.gen(function* () {
    const data = yield* Json.parse(text);
    const orders = yield* Schema.parse(z.array(Order), data);
    return Result.ok(orders);
  });
}
```

The function parses the text, checks its shape and returns the orders. Each `yield*` either hands the next line a value or stops with a typed error. The return type lists every way the function can fail, and only validated orders reach the last line.

The caller decides what a failure means:

```ts
const preview = readOrders(text).match({
  ok: orders => `${orders.length} orders ready to import`,
  err: error => error.message,
});
```

Everything else stays the same. Your router still reads the request, Zod still defines an order, and your database still receives the rows. You can use this style for one upload today and leave every other route alone.

## What we learned from Effect

[Effect](https://effect.website/) showed that putting failures in the type and composing programs with generators makes complex TypeScript much easier to reason about. Modus borrows that idea and leaves out the runtime, so a Result is a plain value that works with `async`/`await` and any framework. [Modus and Effect](/guides/effect/) compares the two in detail.

## Where to go next

1. [Get started](/guides/start/) by reading a CSV file and seeing what happens when a row is malformed.
2. Learn the [mental model](/guides/mental-model/): write a function once, and handle its failures where it is called.
3. Work through [Result basics](/guides/result-basics/), then [generator composition](/guides/results/).
4. Use [narrowing and matching](/guides/narrowing/) to respond differently to each kind of failure.
