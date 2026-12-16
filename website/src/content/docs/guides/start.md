---
title: Getting started
description: Install Modus, call a function that can fail, and combine several steps with Result.gen.
---

In this guide you install Modus and write one small function: it reads a CSV export of order lines and adds up the quantities. Along the way you will see the one idea the rest of the library builds on. **A function that can fail returns a `Result`, not a value that might throw.**

## Install

Modus lives in this repository's pnpm workspace. To use it from another workspace package, add it to that package's dependencies:

```json title="package.json"
{
  "dependencies": {
    "modus.ts": "workspace:*"
  }
}
```

Then run `pnpm install` from the repository root. The package ships TypeScript source, so run it with a bundler or a runtime that loads TypeScript, such as a Node version with native type stripping.

## Call a function that can fail

`Num.parseInteger` turns text into a number. Not every string is a number, so instead of returning `NaN` or throwing, it returns a `Result`:

```ts
import { Num } from "modus.ts";

const good = Num.parseInteger("3");     // Ok(3)
const bad = Num.parseInteger("three");  // Err(Num.ParseError)

if (good.isOk()) {
  console.log(good.value + 1); // 4
}
```

The return type is `Result<number, Num.ParseError>`, so TypeScript knows both outcomes. You can only read `value` after checking that the call succeeded.

Functions that cannot fail, such as `Str.trim`, return plain values. Lookups that may find nothing return `undefined`. Every signature tells you which kind of function you are calling.

## Combine several steps

Now the real task. The export looks like this:

```text
sku,quantity
TEE-01, 2
MUG-07,3
```

Adding up the quantities takes two steps that can fail: parsing the CSV and parsing each number. `Result.gen` lets you write those steps one after another:

```ts
import { Csv, Num, Result, Str } from "modus.ts";

function totalQuantity(csv: string) {
  return Result.gen(function* () {
    const rows = yield* Csv.parse(csv, { headers: true });
    let total = 0;
    for (const row of rows) {
      total += yield* Num.parseInteger(Str.trim(row.quantity));
    }
    return Result.ok(total);
  });
}
```

`yield*` unwraps a successful `Result`, so `rows` is an array of records and each parsed quantity is a number. If a step fails, the function stops there and returns that error. TypeScript collects the possible errors for you:

```ts
totalQuantity(exportText);
// Result<number, Csv.CsvError | Num.ParseError>
```

## Handle the outcome

`totalQuantity` doesn't decide what a failure *means*. A script might print it. An upload form might ask the user for a corrected file. Make that decision where you call the function, with `match`:

```ts
const message = totalQuantity(exportText).match({
  ok: total => `${total} items`,
  err: error => `Cannot read the file: ${error.message}`,
});
```

| Input | Result |
| --- | --- |
| The export above | `Ok(5)` |
| A row with `three` as its quantity | `Err(Num.ParseError)` |
| A cell with an unclosed quote: `TEE-01,"2` | `Err(Csv.CsvError)` |

Each error has a `_tag`, such as `"Num.ParseError"`, which you can use to respond differently to each failure. [Narrowing and matching](/guides/narrowing/) shows how.

## Import less

The root `modus.ts` import is convenient. If you only need one module, you can import it by its subpath instead:

```ts
import * as Str from "modus.ts/str";

Str.trim("  Invoice Number "); // "Invoice Number"
```

Import `Yaml` from `@modus.ts/encoding`. No additional YAML dependency is required.

## Add the companion packages

`modus.ts` runs on any JavaScript host. Add a companion package when you need more:

- `@modus.ts/data-structures` adds immutable maps, sets, typed tuples, asynchronous FIFO queues, priority queues, graphs and tries.
- `@modus.ts/log` adds structured logging, filters and sinks.
- `@modus.ts/platform-node` adds files and paths. Its optional `/Logger` subpath provides file and terminal sinks with `@modus.ts/log`.
- `@modus.ts/platform-browser` adds user-selected files and typed `localStorage`.
- `@modus.ts/http` provides a Fetch client, body readers, status codes, cookies and URL helpers.
- `@modus.ts/encoding` includes Base45 for QR codes.
- `@modus.ts/extras` adds integer math, checksums, fixed-point numbers and case conversion.

Install them the same way as `modus.ts`, with `"workspace:*"`. Each package lists its modules in the [API reference](/docs/references/).

## Next steps

- [Mental model](/guides/mental-model/) explains where to handle errors and why.
- [Result basics](/guides/result-basics/) covers `map`, `andThen` and `match` one step at a time.
- [Modus and Effect](/guides/effect/) compares Modus with Effect, if you know it already.
