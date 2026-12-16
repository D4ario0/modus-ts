---
title: Reading and writing CSV
description: Parse CSV with headers and custom delimiters, stream large files, and write selected columns.
---

Read a CSV file into rows or objects, and write rows back out, with malformed input returned as an error instead of silently corrupted data.

```sh
pnpm add modus.ts @modus.ts/encoding
```

```ts
import { Result } from "modus.ts";
import * as Csv from "@modus.ts/encoding/Csv";
```

[Csv](/api/csv/) keeps every cell as a string, exactly as it appears in the file, so leading zeros and spaces survive. Converting cells to numbers or dates is up to you, for example with a schema or `Num.parse`.

## Parse a string with headers

With `headers: true`, each row becomes an object keyed by the first line. Problems that would silently corrupt your data return a `Csv.CsvError` instead, such as two columns with the same name or a row with the wrong number of cells:

```ts
Csv.parse("id,name\n001,Ana", { headers: true });
// Ok([{ id: "001", name: "Ana" }])

Csv.parse("id,id\n1,2", { headers: true });
// Err(CsvError): "Duplicate column name at row 1"

Csv.parse("id,name\n1,Ana,extra", { headers: true });
// Err(CsvError): "Column count differs from header at row 2"
```

A `CsvError` carries the `record`, `line` and, where it applies, `column`. Without `headers`, each row is a `string[]`.

## Stream a large file

Many European banks export statements with semicolons, because the comma is their decimal separator. This example counts debits as the file arrives in chunks, without loading it all into memory:

```ts
import { Result, Utf8 } from "modus.ts";
import * as Csv from "@modus.ts/encoding/Csv";

const bytes = Utf8.encode(
  "date;description;amount\n" +
  "2025-03-01;Café Lumière;-4,50\n" +
  "2025-03-02;Salary;2500,00\n",
);
const chunks = [bytes.slice(0, 39), bytes.slice(39)]; // splits the "é" in half

const debits = await Result.gen(async function* () {
  let count = 0;
  for await (const record of Csv.decode(chunks, { headers: true, delimiter: ";" })) {
    const row = yield* record;
    if (row.amount.startsWith("-")) count++;
  }
  return count;
});
// Ok(1)
```

The chunks can come from a Node file stream or `response.body`. A chunk boundary may fall anywhere, even inside a quoted field or a multi-byte character, and the decoder reassembles it. Use `Csv.decode` for UTF-8 bytes and `Csv.decodeString` for chunks of text.

Each `record` is a `Result`, so `yield*` either gives you the row or ends the workflow at the first malformed record. To protect against a single enormous record, such as a missing closing quote, set `maxRecordSize`. It counts UTF-16 code units and defaults to 1,048,576.

## Write selected columns

`Csv.stringify` writes rows back out. With object rows, `columns` chooses which fields to write and in what order. Cells that contain a delimiter, quote or line break are quoted for you:

```ts
import { Result } from "modus.ts";
import * as Csv from "@modus.ts/encoding/Csv";

const input = `name,email,role
"Lee, Jo",jo@example.com,admin
Ana Ruiz,ana@example.com,viewer`;

const contacts = Result.gen(function* () {
  const rows = yield* Csv.parse(input, { headers: true });
  return yield* Csv.stringify(rows, { columns: ["name", "email"], headers: true });
});
// Ok('name,email\r\n"Lee, Jo",jo@example.com\r\nAna Ruiz,ana@example.com')
```

Object rows without `columns`, or a cell that is not a string, return a `Csv.StringifyError`.

Lines end with `\r\n` by default, as the CSV standard specifies. Pass `newline: "\n"` if you prefer Unix line endings.

## Write a large file

For large outputs, `Csv.encodeString` yields one line at a time and `Csv.encode` yields UTF-8 bytes that you can pipe into a file or response. Both accept an array or any async iterable of rows, yield one `Result` per record, end every record with the newline (including the last) and stop at the first `StringifyError`.

```ts
import { AsyncIter } from "modus.ts";
import * as Csv from "@modus.ts/encoding/Csv";

await AsyncIter.collectResult(Csv.encodeString([["a"], ["b"]], { newline: "\n" }));
// Ok(["a\n", "b\n"])
```

See [streams](/guides/streams/) for combining them with other stream helpers.
