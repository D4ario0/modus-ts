---
title: Working with streams
description: Read files and responses as lines, stop early, batch items and handle per-item errors.
---

Process a file, socket or `fetch` body one piece at a time: bytes to lines, per-item errors, early exit and batching.

```sh
pnpm add modus.ts
```

```ts
import { AsyncIter, Iter, TextStream } from "modus.ts";
// Each is also a subpath: import * as AsyncIter from "modus.ts/Stream/AsyncIter";
```

`TextStream`, `AsyncIter` and `Iter` are documented together under [Stream](/api/stream/). They use the same `Result` handling as the rest of Modus; see [errors as values](/guides/errors-as-values/).

## Bytes to lines

A chunk boundary can fall in the middle of a character or a line. `TextStream.decode` turns bytes into text and `TextStream.lines` turns text into lines. Both handle splits anywhere, so you never stitch chunks back together yourself.

```ts
import { AsyncIter, TextStream, Utf8 } from "modus.ts";

const bytes = Utf8.encode("one\ntwo\nthree\n");
const chunks = [bytes.slice(0, 5), bytes.slice(5)]; // cuts "two" in half

const lines = TextStream.lines(TextStream.decode(chunks));
const result = await AsyncIter.collectResult(lines);
// Ok(["one", "two", "three"])
```

The source can be an array, a generator, a Node file stream or a `ReadableStream`, such as `response.body`. Invalid UTF-8 becomes a `TextStream.DecodeError` instead of replacement characters.

## A stream of Results ends at its first error

`decode` and `lines` yield `Result` values, and every stream in Modus follows the same rule: after the first `Err`, the stream ends. Items before the error arrive normally, and nothing after it is read.

In a `for await` loop, the loop variable is already a `Result`. Yield it inside `Result.gen` to stop at the first failure.

```ts
import { Result, TextStream } from "modus.ts";

const count = await Result.gen(async function* () {
  let total = 0;
  for await (const line of TextStream.lines(TextStream.decode(chunks))) {
    const text = yield* line; // the first Err leaves the generator
    if (text !== "") total++;
  }
  return total;
});
```

## Parse each line

`AsyncIter.andThen` chains a fallible step onto each success. Because the stream stops at the first error, the first bad line ends the whole stream.

```ts
import { AsyncIter, Json, TextStream, Utf8 } from "modus.ts";

const ndjson = '{"id":1}\n{"id":2}\nnot json\n{"id":4}\n';
const lines = TextStream.lines(TextStream.decode([Utf8.encode(ndjson)]));

await AsyncIter.collectResult(AsyncIter.andThen(lines, line => Json.parse(line)));
// Err(JsonError): the third line. The fourth line is never read.
```

That is the right behavior when the whole file must be valid. When one bad record shouldn't stop the rest, give each line its own `Result` instead, as shown next.

## Keep going past bad records

`AsyncIter.partitionResult` reads the whole stream and returns `[values, errors]`. Use it when an error belongs to one record rather than to the whole file. Map each line to its own `Result` first, so a bad line doesn't end the stream.

```ts
import { AsyncIter, Json, TextStream } from "modus.ts";

const rows = AsyncIter.map(
  TextStream.lines(TextStream.decode(chunks)),
  line => line.flatMap(text => Json.parse(text)),
);

const [records, failures] = await AsyncIter.partitionResult(rows);
// records: [{ id: 1 }, { id: 2 }, { id: 4 }]. failures: one JsonError for "not json".
```

Here `map` turns each line into a `Result`, so a bad line is just another item and the stream keeps going. A failure while *decoding* the bytes is different: it still ends the stream, because nothing after invalid UTF-8 can be trusted.

## Stop early and release the source

Every function in `AsyncIter` is an async generator, so nothing is read until you ask for it, and leaving the loop closes the source. `AsyncIter.take` stops after `n` items without reading an extra one.

```ts
const firstTen = await AsyncIter.collectResult(
  AsyncIter.take(TextStream.lines(TextStream.decode(response.body!)), 10),
);
// The response body is cancelled after the tenth line.
```

The same applies to `break`, `return` and a thrown error inside a `for await` loop.

## Transform, batch and combine

| You want | Use |
|---|---|
| Change each item | `map`, `filter`, `tap` |
| Skip or limit | `drop`, `take` |
| Group into arrays of *n* | `chunk`, for example to insert 500 rows at a time |
| Flatten or de-duplicate | `flatMap`, `uniqueBy` |
| One source after another | `concat` |
| Whichever source has data first | `merge` |
| Pair two sources | `zipWith` |
| Read it all | `collect`, `reduce` |

`chunk` checks its size first and returns a `Result` holding the stream, so an invalid size such as `0` is an `Err` before anything is read:

```ts
import { AsyncIter, Result } from "modus.ts";

const saved = await Result.gen(async function* () {
  const batches = yield* AsyncIter.chunk(rows, 500);
  for await (const batch of batches) {
    await saveAll(batch); // the last batch may be shorter
  }
  return "done";
});
```

Callbacks may be async. They run one item at a time, in order. A callback that throws is treated as a bug, not an expected failure: it raises a `Panic` and the sources are closed.

## Synchronous data

`Iter` offers the same Result-aware helpers for ordinary iterables. It leaves out what native iterator helpers already provide: `map`, `filter`, `take`, `drop`, `flatMap`, `reduce` and `toArray`.

```ts
import { Iter, Json } from "modus.ts";

Iter.collectResult(Iter.andThen(Iter.ok(["1", "2", "x"]), s => Json.parse(s)));
// Err(JsonError): stops at "x"

[...Iter.chunkValues([1, 2, 3, 4, 5], 2).getOrThrow()]; // [[1, 2], [3, 4], [5]]
```

## Streams in other modules

These readers also work incrementally and follow the same rules: `Csv.decode` and `Csv.encode` from `@modus.ts/encoding/Csv` ([CSV guide](/guides/csv/)), `Xml.elements` and `Xml.eventsAsync` from `@modus.ts/encoding/Xml` ([XML guide](/guides/xml/)), and [`HttpBody.stream`](/api/httpbody/) from `@modus.ts/http`. Their results plug into `AsyncIter` directly.
