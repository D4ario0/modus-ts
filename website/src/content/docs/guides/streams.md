---
title: Working with streams
description: Read files and responses as lines, stop early, batch items and handle per-item errors.
---

A log file, a socket or a `fetch` body arrives in chunks, and loading it all into memory first is slow or impossible. [TextStream](/api/textstream/), [AsyncIter](/api/asynciter/) and [Iter](/api/iter/) let you process input one piece at a time, with the same `Result` handling as the rest of Modus.

## Bytes to lines

A chunk boundary can fall in the middle of a character or a line. [TextStream.decode](/api/textstream/#decode) turns bytes into text and [TextStream.lines](/api/textstream/#lines) turns text into lines. Both handle splits anywhere, so you never stitch chunks back together yourself.

```ts
import { AsyncIter, TextStream, Utf8 } from "modus-ts";

const bytes = Utf8.encode("one\ntwo\nthree\n");
const chunks = [bytes.slice(0, 5), bytes.slice(5)]; // cuts "two" in half

const lines = TextStream.lines(TextStream.decode(chunks));
const result = await AsyncIter.collectResult(lines);
// Ok(["one", "two", "three"])
```

The source can be an array, a generator, a Node file stream or a `ReadableStream`, such as `response.body`. Invalid UTF-8 becomes a `TextStream.DecodeError` instead of replacement characters.

## A stream of Results ends at its first error

`decode` and `lines` yield `Result` values, and every stream in Modus follows the same rule: **after the first `Err`, the stream ends**. Items before the error arrive normally, and nothing after it is read.

In a `for await` loop, the loop variable is already a `Result`. Yield it inside `Result.gen` to stop at the first failure.

```ts
import { Result, TextStream } from "modus-ts";

const count = await Result.gen(async function* () {
  let total = 0;
  for await (const line of TextStream.lines(TextStream.decode(chunks))) {
    const text = yield* line; // the first Err leaves the generator
    if (text !== "") total++;
  }
  return Result.ok(total);
});
```

## Parse each line

[AsyncIter.andThen](/api/asynciter/#andthen) chains a fallible step onto each success. Because the stream stops at the first error, the first bad line ends the whole stream.

```ts
import { AsyncIter, Json, TextStream, Utf8 } from "modus-ts";

const ndjson = '{"id":1}\n{"id":2}\nnot json\n{"id":4}\n';
const lines = TextStream.lines(TextStream.decode([Utf8.encode(ndjson)]));

await AsyncIter.collectResult(AsyncIter.andThen(lines, line => Json.parse(line)));
// Err(JsonError): the third line. The fourth line is never read.
```

That is the right behavior when the whole file must be valid. When one bad record shouldn't stop the rest, give each line its own `Result` instead, as shown next.

## Keep going past bad records

[AsyncIter.partitionResult](/api/asynciter/#partitionresult) reads the whole stream and returns `[values, errors]`. Use it when an error belongs to one record rather than to the whole file. Map each line to its own `Result` first, so a bad line doesn't end the stream.

```ts
import { AsyncIter, Json, TextStream } from "modus-ts";

const rows = AsyncIter.map(
  TextStream.lines(TextStream.decode(chunks)),
  line => line.andThen(text => Json.parse(text)),
);

const [records, failures] = await AsyncIter.partitionResult(rows);
// records: every line that parsed. failures: one JsonError per bad line.
```

Here `map` turns each line into a `Result`, so a bad line is just another item and the stream keeps going. A failure while *decoding* the bytes is different: it still ends the stream, because nothing after invalid UTF-8 can be trusted.

## Stop early and release the source

Every function in `AsyncIter` is an async generator, so nothing is read until you ask for it, and **leaving the loop closes the source**. [AsyncIter.take](/api/asynciter/#take) stops after `n` items without reading an extra one.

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
| Change each item | [`map`](/api/asynciter/#map), [`filter`](/api/asynciter/#filter), [`tap`](/api/asynciter/#tap) |
| Skip or limit | [`drop`](/api/asynciter/#drop), [`take`](/api/asynciter/#take) |
| Group into arrays of *n* | [`chunk`](/api/asynciter/#chunk), for example to insert 500 rows at a time |
| Flatten or de-duplicate | [`flatMap`](/api/asynciter/#flatmap), [`uniqueBy`](/api/asynciter/#uniqueby) |
| One source after another | [`concat`](/api/asynciter/#concat) |
| Whichever source has data first | [`merge`](/api/asynciter/#merge) |
| Pair two sources | [`zipWith`](/api/asynciter/#zipwith) |
| Read it all | [`collect`](/api/asynciter/#collect), [`reduce`](/api/asynciter/#reduce) |

```ts
import { AsyncIter } from "modus-ts";

for await (const batch of AsyncIter.chunk(rows, 500)) {
  await saveAll(batch); // the last batch may be shorter
}
```

Callbacks may be async. They run one item at a time, in order. A callback that throws is treated as a bug, not an expected failure: it raises a `Panic` and the sources are closed.

## Synchronous data

[Iter](/api/iter/) offers the same Result-aware helpers for ordinary iterables. It leaves out what native iterator helpers already provide: `map`, `filter`, `take`, `drop`, `flatMap`, `reduce` and `toArray`.

```ts
import { Iter, Json } from "modus-ts";

Iter.collectResult(Iter.andThen(Iter.ok(["1", "2", "x"]), s => Json.parse(s)));
// Err(JsonError): stops at "x"

[...Iter.chunkValues([1, 2, 3, 4, 5], 2)]; // [[1, 2], [3, 4], [5]]
```

## Streams in other modules

These readers also work incrementally and follow the same rules: [Csv.decode](/api/csv/#decode) and `Csv.encode`, the [XML readers](/guides/xml/), and `HttpBody.stream`. Their results plug into `AsyncIter` directly.
