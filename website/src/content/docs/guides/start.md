---
title: Getting started
description: Install Modus and meet the Result type through three styles - Go-like checks, Rust-like chains and generators.
---

I built Modus for the work that sits between the libraries you already picked. The idea everything else builds on: a function that can fail for an expected reason returns a `Result` instead of throwing.

## Install

```sh
npm install modus.ts
```

Companion packages install the same way, for example `@modus.ts/encoding` (CSV, XML, YAML, TOML), `@modus.ts/http` and `@modus.ts/crypto`. Modus ships TypeScript source, so run it with a bundler or a runtime that loads TypeScript, such as a recent Node with type stripping.

## The Result type

Everything in Modus is built on one type:

```ts
type Result<Value, Err> = Ok<Value> | Error<Err>;
```

`Ok` carries a `value` and has `ok: true`. `Error` carries a typed `error` and has `ok: false`. That shape is a discriminated union: check `ok` and TypeScript knows which side you are on. It lets us wrap any fallible operation in a well-typed Result, so every way a program can fail is in its type, and the compiler shows you each one before production does.

Because it is a plain value, you can work with it in whichever style reads best.

## Go-like checks

Destructure it, check the error, return early:

```ts
import { Base64 } from "modus.ts";

function readAttachment(encoded: string) {
  const { value: bytes, error } = Base64.decode(encoded);
  if (error) return error;
  return bytes;
}
```

Functions that cannot fail, such as `Str.trim`, return plain values.

## Rust-like chains

When each step feeds the next, chain them. `map` transforms the value, `flatMap` runs a step that returns another Result, and `fold` turns both outcomes into one value. A failure skips every remaining step:

```ts
import { Num } from "modus.ts";
import { Url } from "@modus.ts/http";

const quantity = (link: string) =>
  Url.parse(link)
    .map(url => url.searchParams.get("qty") ?? "1")
    .flatMap(Num.parseInteger)
    .fold(
      count => `Quantity: ${count}`,
      error => `Invalid quantity: ${error.message}`,
    );

quantity("https://shop.example/cart?qty=3"); // "Quantity: 3"
quantity("https://shop.example/cart?qty=two"); // "Invalid quantity: ..."
```

`Url` and `Num` know nothing about each other. They chain because both return a Result.

## Generators

For several steps in a row, `Result.gen` reads like plain TypeScript. Put `yield*` in front of anything that can fail, and handle the failure once at the end:

```ts
import { Num, Result, Str } from "modus.ts";
import { Csv } from "@modus.ts/encoding";

function totalQuantity(csv: string) {
  return Result.gen(function* () {
    const rows = yield* Csv.parse(csv, { headers: true });
    let total = 0;
    for (const row of rows) {
      total += yield* Num.parseInteger(Str.trim(row.quantity ?? ""));
    }
    return total;
  });
}
// (csv: string) => Result<number, Csv.CsvError | Num.ParseError>
```

The error type is the union of every step that can fail, and every error has a `_tag` so you can respond to each one differently.

When a whole function is one generator, `Result.fn` skips the wrapper and names the function:

```ts
const totalQuantity = Result.fn("totalQuantity")(function* (csv: string) {
  const rows = yield* Csv.parse(csv, { headers: true });
  let total = 0;
  for (const row of rows) {
    total += yield* Num.parseInteger(Str.trim(row.quantity ?? ""));
  }
  return total;
});
// (csv: string) => Result<number, Csv.CsvError | Num.ParseError>
```

[Composing steps](/guides/results/#define-a-function) covers the name and `this.name`.

## Import less

Each module also has a subpath export, such as `import * as Str from "modus.ts/Str"`.

## What to read next

1. [Philosophy](/guides/philosophy/): what Modus is for and what it leaves out.
2. [Errors as values](/guides/errors-as-values/), [composing steps](/guides/results/) and [narrowing and matching](/guides/narrowing/).
3. Recipes: [CSV](/guides/csv/), [XML](/guides/xml/), [HTTP with retries](/guides/http/), [cryptography](/guides/crypto/), [schedules and alarms](/guides/schedules/), [services](/guides/services/), [dates](/guides/dates/) and [streams](/guides/streams/).

If you already know Effect, [Modus and Effect](/guides/effect/) compares the two.
