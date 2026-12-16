---
title: Modus and Effect
description: How Modus compares with Effect, what each one is good at, and how to use both in one codebase.
---

[Effect](https://effect.website/) is the closest well-known relative of Modus, and Modus borrows from it on purpose: expected failures belong in the return type, and generators let a chain of fallible steps read top to bottom. What Modus leaves out is just as deliberate. It has no runtime, no fibers, no layers and no large combinator vocabulary, because code that a new teammate can read without training matters more to us than the extra power. A `Result` is a plain value. It works with `async`/`await`, with any framework and with code that has never heard of Modus.

This page compares the two so you can pick the right tool, or use both together.

## The same task in both

Read a JSON body and validate it. In Effect:

```ts
import { Effect } from "effect";

const readOrder = (body: string) =>
  Effect.gen(function* () {
    const data = yield* parseJson(body);
    const order = yield* validateOrder(data);
    return order;
  });
// Effect<Order, JsonError | ValidationError, never>

const order = await Effect.runPromise(readOrder(body));
```

In Modus:

```ts
import { Json, Result, Schema } from "modus.ts";

const readOrder = (body: string) =>
  Result.gen(function* () {
    const data = yield* Json.parse(body);
    const order = yield* Schema.parse(Order, data);
    return order;
  });
// Result<Order, Json.JsonError | Schema.SchemaError | Schema.AsyncSchemaError | Schema.ValidatorError>

const order = readOrder(body);
```

The code looks almost the same, but it behaves differently:

- Effect describes the work, and Modus does it. `readOrder` in Effect returns a description of a program. Nothing happens until a runtime runs it, here with `Effect.runPromise`. In Modus, `Result.gen` runs right away and returns the outcome.
- Effect tracks requirements, and Modus uses parameters. An Effect has a third type parameter for the services it needs, such as a database or a clock, which you provide through layers. Modus has no equivalent. A function that needs a database takes one as an argument.
- Effect brings its own async model, and Modus uses yours. Effect runs work on fibers that you can interrupt, race and supervise. An async Modus function returns an `AsyncResult<T, E>`, which you `await` like any other promise to get a `Result`.

## Side by side

| | Effect | Modus |
| --- | --- | --- |
| Main type | `Effect<A, E, R>`: a lazy program | `Result<T, E>`: a finished outcome |
| When code runs | When a runtime runs it | When you call the function |
| Async | Fibers, interruption, structured concurrency | Promises, `AbortSignal`, `Semaphore` and `Deferred` |
| Dependencies | Context and layers in the type | Function parameters |
| Expected errors | Typed `E` channel, `Data.TaggedError` | Typed `E`, Modus's own `TaggedError` |
| Bugs | Defects, reported with the cause | Thrown, not returned. A callback that throws inside some Modus helpers is rethrown as a `Panic` that keeps the original cause |
| Resources | `Scope`, `acquireRelease` | `try`/`finally`, `using`, `await using` |
| Retries and scheduling | `Schedule`, built in | `Schedule` retries Result operations with fixed or exponential delays and optional jitter |
| Validation | Effect Schema | Any [Standard Schema](https://standardschema.dev/): Zod, Valibot, ArkType, or Effect Schema through `Schema.standardSchemaV1` |
| Streams | `Stream`, with backpressure and concurrency | Async iterables of Results (`AsyncIter`) |
| Observability | Tracing, metrics and logging built in | `Log` in core. Tracing is left to you |
| Adopting it | Works best when much of the app uses it | Works one function at a time |

## When to choose Effect

Choose Effect when the hard parts of your application are coordination problems. Examples include many concurrent tasks that must be cancelled together, retries with backoff, resources that must always be released, and services you want to swap in tests. Effect solves these consistently, and the benefit grows the more of your application uses it.

That consistency costs something: your team learns a new way to write TypeScript, and every boundary with code outside Effect needs a decision about where to run the program. For a team ready to make that investment, it pays off.

## When to choose Modus

Choose Modus when you want typed failures for everyday work, such as parsing a CSV, reading a date or calling an API, without changing how the rest of the application is written. Results are ordinary values. A function returning one works with `async`/`await`, with any framework, and with code that has never heard of Modus. You can adopt it in one route and stop there.

Modus also ships format modules in `@modus.ts/encoding`, such as CSV, XML, YAML and TOML, and every module reports failures the same way.

The trade-off is that Modus gives you less. There is no built-in interruption across a tree of tasks, no dependency injection and no tracing. If you find yourself rebuilding those by hand, that is the signal to look at Effect.

## Use both

The two work together. Modus functions are synchronous or return promises, so you can lift a `Result` into an Effect with a few lines:

```ts
import { Effect } from "effect";
import type { Result } from "modus.ts";
import { Csv } from "@modus.ts/encoding";

const fromResult = <T, E>(result: Result<T, E>): Effect.Effect<T, E> =>
  result.ok ? Effect.succeed(result.value) : Effect.fail(result.error);

const program = Effect.gen(function* () {
  const rows = yield* fromResult(Csv.parse(upload, { headers: true }));
  // ...continue with Effect
});
```

In the other direction, run an Effect at the edge of your program and turn its outcome into a `Result` for code that uses Modus.

You can start with Modus to bring typed errors into an existing codebase. If you later need Effect's runtime, functions that already return Results move over easily.
