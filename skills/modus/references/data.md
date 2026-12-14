# Data formats, validation and streams

## Validation with Standard Schema

Modus works with any Standard Schema library (Zod, Valibot, ArkType) and ships none.

- `Schema.parse(schema, value)` → `Result<Output, SchemaError | AsyncSchemaError>`. Needs a synchronous schema; a schema with async refinements returns `AsyncSchemaError` (usually a bug, map it to a 500).
- `Schema.parseAsync(schema, value)` → `Promise<Result<…>>` for async schemas.
- A schema that *throws* (instead of reporting issues) becomes a `Panic`.

## JSON, TOML, YAML

| Function | Returns |
|---|---|
| `Json.parse(text)` | `Result<unknown, Json.JsonError>` |
| `Json.decode(schema, text)` / `Json.decodeAsync` | Parse and validate in one call |
| `Json.stringify(value)` | `Result<string, Json.JsonError>` (cycles, BigInt… are errors, not throws) |
| `Toml.parse(text)`, `Toml.decode(schema, text)`, `Toml.decodeAsync` | TOML 1.1 |
| `Yaml.parse` / `Yaml.decode` | Import from `"modus/encoding/Yaml"`; needs the optional `yaml` peer dependency |

Use `decode` when you just need typed data. Parse and validate separately when the raw value comes
from elsewhere or should be logged before validation:

```ts
const config = Result.gen(function* () {
  const raw = yield* Json.parse(text);
  const settings = yield* Schema.parse(Config, raw);
  return Result.ok(settings);
});
```

## CSV

`Csv` keeps every cell as a string exactly as written (leading zeros and spaces survive); converting
cells is up to you. Full API: `https://d4ario0.github.io/modus-ts/api/csv.md`.

- `Csv.parse(text, { headers: true, delimiter: ";" })` → rows as objects keyed by the header, or `Csv.CsvError` for duplicate column names or wrong cell counts.
- `Csv.decode(byteChunks, opts)` / `Csv.decodeString(textChunks, opts)` stream records as an async iterable of Results. Chunk boundaries may fall anywhere, even inside a quoted field or multi-byte character. `maxRecordSize` (UTF-16 units, default 1,048,576) guards against huge records.
- `Csv.stringify(rows, { columns: ["name", "email"], headers: true })` → `Result<string, Csv.StringifyError>`. Quotes cells containing delimiters, quotes or newlines. Lines end with `\r\n`; pass `newline: "\n"` for Unix.
- `Csv.encodeString` yields lines, `Csv.encode` yields UTF-8 bytes for large outputs.

```ts
const debits = await Result.gen(async function* () {
  let count = 0;
  for await (const record of Csv.decode(chunks, { headers: true, delimiter: ";" })) {
    const row = yield* record; // first malformed record ends the workflow
    if (row.amount.startsWith("-")) count++;
  }
  return Result.ok(count);
});
```

To convert cells, combine with `Arr.traverse` (all must succeed), `Arr.partitionMap` (report bad rows) or `Arr.filterMap` (drop bad rows).

## XML

A strict XML 1.0 reader and Canonical XML 1.0 writer. DTDs are refused; only the five predefined
entities and character references resolve; errors carry `line` and `column`.

| You have | Use |
|---|---|
| A whole document and a schema | `Xml.decode(schema, text)` |
| The same schema for many documents | `const shape = yield* Xml.shape(schema)`, then `shape.decode(text)` |
| A whole document as a tree | `Xml.parse(text)` (namespace-aware); `element.canonical()` writes canonical XML |
| Tokens one at a time | `Xml.events` |
| Chunked or streamed input | `Xml.eventsAsync` or `Xml.eventChunks` |
| A large file of repeated records | `Xml.elements`, one matching record at a time |

`Xml.decode` reads structure from the schema when it can (Zod, or anything exposing
`~standard.jsonSchema`; otherwise pass `{ json }`). Otherwise it maps the document with
`Xml.toValue` (`"@attr"` for attributes, `"#text"` for text, arrays for repeats) and validates that.
Read the JSDoc on `Xml.decode` in `node_modules/modus/src/encoding/Xml.ts` for the mapping details.

## Bytes and text encodings

`Utf8.encode(str)` → bytes; `Utf8.decode(bytes)` → `Result` (strict, no replacement characters).
`Base64.encode`/`encodeUrl` → string; `Base64.decode`/`decodeUrl`/`decodeStr`/`decodeStrUrl` → `Result`.
`Hex.encode`/`Hex.decode` the same way. `Bytes` has concat, compare, search and `equalsConstantTime`.

## Streams

Every fallible stream is `Iterable<Result<T, E>>` or `AsyncIterable<Result<T, E>>` and **ends after its first `Err`**.

- `TextStream.decode(chunks)` turns byte chunks (array, generator, Node stream, `ReadableStream` such as `response.body`) into text; `TextStream.lines(text)` into lines. Splits anywhere are handled. Invalid UTF-8 is a `TextStream.DecodeError`.
- `AsyncIter`: `map`, `filter`, `filterMap`, `tap`, `take`, `drop`, `flatMap`, `scan`, `chunk`, `concat`, `merge`, `collect`, `reduce`, plus Result-aware `collectResult`, `partitionResult`, `mapOk`, `mapError`, `andThen`, `uniqueBy`, `zipWith`.
- `Iter`: the synchronous Result-aware counterparts (`collectResult`, `partitionResult`, `andThen`, `chunk`, `chunkValues`, `filterMap`, …).

Pick the error policy deliberately:

```ts
// Whole input must be valid: the first bad line ends the stream.
await AsyncIter.collectResult(AsyncIter.andThen(lines, line => Json.parse(line)));

// One bad record shouldn't stop the rest: give each line its own Result, then partition.
const [rows, errors] = await AsyncIter.partitionResult(
  AsyncIter.map(lines, line => line.andThen(text => Json.parse(text))),
);
```

Inside `Result.gen(async function* …)`, a `for await` loop with `const value = yield* item` stops at the first failure.
