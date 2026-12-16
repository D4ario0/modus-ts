---
title: Philosophy
description: Modus is a progressive standard library for TypeScript. Modules that work together, failures you can see, and code you can read, so your time goes to the domain problem.
---

## The incremental ecosystem

By the time I start a TypeScript project, most decisions are already made:

- Runtime: Node, Cloudflare Workers, Vercel.
- Frameworks: React, Svelte, Astro, TanStack Start, Hono.
- Input validation: Zod, Valibot, ArkType.
- Database: Drizzle, Kysely, Prisma.
- Auth: Better Auth, Clerk, Supabase Auth.

Everything between those choices is still mine. I parse the CSV upload, retry the flaky API, round the invoice total, convert the time zone, decide what happens when any of it fails, and evaluate yet another small library for each piece.

Modus is the incremental ecosystem for that work: a progressive standard library whose modules are built to work together from the start. It takes direct inspiration from [Effect](https://effect.website/), but it stays pragmatic and prefers plain, boring TypeScript over new patterns to learn.

## Get the plumbing out of the way

Most engineers want to finish the job and keep the risk low. We already know which tools make that possible: typed errors, schema validation, precise decimals, time zone-aware dates, streaming parsers, retries with backoff. The problem is that they arrive as a dozen packages, each with its own way to fail, and the glue between them is the part nobody tests.

Every project rebuilds the same pieces: a `safeJsonParse`, a fetch wrapper that checks `response.ok`, a money helper that avoids `0.1 + 0.2`, a retry loop. That work is not the product. Modus ships those pieces once, tested and documented, so your time goes to the domain: pricing rules, claims workflows, the shipping estimate that is wrong for one country.

This matters more now. AI tools write the plumbing quickly, and also write it slightly differently every time. When your primitives come from one library with one convention, generated code and hand-written code read the same and fail the same way. Review is faster because there is less to review.

## One convention, every module

Every function that can fail returns a `Result`: the value or a typed error. Every function that cannot fail returns a plain value. No module throws for an expected failure, returns `undefined` to mean "invalid", or hands back a validation report in its own format.

That one rule is what makes the modules fit together:

```ts
import { Json, Result, Schema } from "modus.ts";
import * as z from "zod";

const Order = z.object({ id: z.string(), quantity: z.number().int().positive() });

function readOrders(text: string) {
  return Result.gen(function* () {
    const data = yield* Json.parse(text);
    const orders = yield* Schema.parse(z.array(Order), data);
    return Result.ok(orders);
  });
}

const message = readOrders('[{"id":"A1","quantity":2}]').fold(
  orders => `${orders.length} orders ready`,
  error => `${error._tag}: ${error.message}`,
);
```

`Json.parse` and `Schema.parse` come from different modules and know nothing about each other. They compose because both return `Result`. The return type of `readOrders` lists every way it can fail, so the caller sees the failures in its editor before it sees them in production. The same holds for `@modus.ts/http`, `@modus.ts/encoding`, `@modus.ts/crypto` and the other packages: an HTTP error, a CSV parse error and a decryption error all arrive the same way and can be handled in one place.

## Progressive: adopt one function at a time

Modus does not ask you to restructure an application. There is no runtime to start, no context to thread through, no framework to wrap. A `Result` is a plain value that works with `async`/`await`, your router, your ORM and your test runner.

- Start with one module. Replace a `JSON.parse` with `Json.decode` in one route and leave the rest alone.
- Bring your own validator. `Schema` accepts any [Standard Schema](https://standardschema.dev/), so Zod, Valibot and ArkType schemas work as they are.
- Install only what you use. `modus.ts` is the core. Larger areas such as HTTP, encodings, crypto, PKI, math and i18n are separate `@modus.ts/*` packages. Every package is marked side-effect free, so bundlers drop the modules you never import.

## How Effect shaped Modus

[Effect](https://effect.website/) inspired the idea behind Modus: a TypeScript ecosystem whose modules share conventions and work together. Its influence runs through the project, from which modules we build to how we design their APIs and implement them.

Where Modus differs is in what you need to adopt. You can use a single function without introducing a new runtime or changing how the rest of your application works. [Modus and Effect](/guides/effect/) compares the two and covers when Effect is the better choice.

## What we optimize for

- Readable code over clever code. An engineer new to the code base should follow a function top to bottom without learning a new vocabulary.
- Visible failure. If a function can fail, the failure is in its type. Bugs are still allowed to throw; `Result` is for failures the caller should handle.
- Cohesion over coverage. A module is added when it fits the same conventions as the rest, not because a category is missing.
- Standards first. Web APIs, `Temporal`, Web Crypto and Standard Schema come before custom abstractions, so what you learn here carries over.

## Where to go next

1. [Getting started](/guides/start/): install Modus and meet the `Result` type.
2. [Errors as values](/guides/errors-as-values/): the one convention, in depth.
3. [Composing steps](/guides/results/) and [narrowing and matching](/guides/narrowing/).
4. Pick a recipe: [CSV](/guides/csv/), [XML](/guides/xml/), [streams](/guides/streams/), [HTTP](/guides/http/), [dates](/guides/dates/), [cryptography](/guides/crypto/), [schedules](/guides/schedules/) or [services](/guides/services/).

:::note[Author's note]
I started Modus because every new project began the same way. I installed better-auth, Zod, Kysely and the rest, and everything around them was still work for me. Either I rebuilt small primitives from scratch, because they were too small to justify a library, or I rethought my architecture yet again to make the pieces fit.

Effect was the closest thing I found. But I still want to read my code, and Effect wasn't reducing the number of lines I had to understand. Modus is my answer: the primitives I kept rewriting, in one place, in code that reads like plain TypeScript.
:::

## Credits

Modus builds on the work of these projects and their authors:

- [temporal-polyfill](https://github.com/fullcalendar/temporal-polyfill) by Adam Shaw. Vendored in core as `Temporal` (MIT, with `temporal-spec` under Apache-2.0).
- [Effect](https://github.com/Effect-TS/effect) by the Effect team. Effect inspired the Modus ecosystem. Across Modus, we’ve drawn on Effect’s API designs, studied its implementations and adapted code directly from its MIT-licensed source.
- [typescript-result](https://github.com/everweij/typescript-result) by Erik Verweij. `Result` and `AsyncResult` are adapted from it (MIT).
- [noble cryptography](https://paulmillr.com/noble/) by Paul Miller. `@modus.ts/crypto` uses `@noble/hashes`, `@noble/curves` and `@noble/ciphers` (MIT).
- [node-forge](https://github.com/digitalbazaar/forge) by Digital Bazaar. A reference for `@modus.ts/pki`.
- [LogTape](https://github.com/dahlia/logtape). A reference for the `Log` design.

License texts for adapted and vendored code are in each package's `NOTICE`.
