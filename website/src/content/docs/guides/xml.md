---
title: Reading and writing XML
description: Decode XML with a schema, read it as a tree, process huge files record by record and write canonical output.
---

Read XML into typed values or a tree, process huge files one record at a time, and write the byte-exact canonical form that XML signatures need.

```sh
pnpm add modus.ts @modus.ts/encoding
```

```ts
import { Result } from "modus.ts";
import * as Xml from "@modus.ts/encoding/Xml";
```

[Xml](/api/xml/) is a strict XML 1.0 reader and a Canonical XML 1.0 writer. It reads documents several ways, so first pick the one that matches your task.

| You have | Use |
|---|---|
| A document and a type you expect | [`Xml.decode(schema, text)`](#decode-with-a-schema) |
| A document with namespaces, or one you need to inspect | [`Xml.parse(text)`](#read-it-as-a-tree) |
| A large file of repeated records | [`Xml.elements(chunks, path)`](#process-large-files) |
| A stream, and only some events matter | [`Xml.eventsAsync(chunks)`](#low-level-events) |
| Output that must be byte-exact for a signature | [`element.canonical()`](#write-canonical-xml) |

## Decode with a schema

XML has no numbers or arrays, only text and elements. `Xml.decode` reads the structure from your schema, then validates the result with that same schema.

```ts
import * as Xml from "@modus.ts/encoding/Xml";
import * as z from "zod";

const Order = z.object({
  "@id": z.coerce.number(),
  customer: z.string(),
  line: z.array(z.object({ sku: z.string(), qty: z.number() })),
});

const xml = `<order id="7">
  <customer>Ada</customer>
  <line><sku>A</sku><qty>2</qty></line>
  <line><sku>B</sku><qty>1</qty></line>
  <note>ignored</note>
</order>`;

Xml.decode(Order, xml);
// Ok({ "@id": 7, customer: "Ada", line: [{ sku: "A", qty: 2 }, { sku: "B", qty: 1 }] })
```

How elements map to values:

- A property is a child element, matched by local name. Prefix with `@` for an attribute (`"@id"`). Use `"#text"` for the text of an element that also has attributes or children.
- An array property collects every child with that name, in order. One element still gives a one-item array, and none gives `[]`.
- Where the schema asks for a number or boolean, text is converted first. Text that does not convert is left alone, so the schema reports it.
- Elements the schema never mentions, like `<note>`, are skipped without being built.

A wrong value is a schema error that names the path, such as `line.0.qty: Invalid input: expected number, received string` with Zod. Malformed XML is an `Xml.ParseError`.

### Reuse a schema across many documents

`decode` caches what it learns from a schema. To fail once at startup instead of on each document, compile it yourself with `Xml.shape`.

```ts
import { Result } from "modus.ts";
import * as Xml from "@modus.ts/encoding/Xml";

const totals = Result.gen(function* () {
  const shape = yield* Xml.shape(Order);
  const first = yield* shape.decode(xmlOne);
  const second = yield* shape.decode(xmlTwo);
  return first.line.length + second.line.length;
});
```

### When the schema cannot describe its shape

Zod, or any library that exposes a JSON Schema, tells `decode` what to expect. Valibot does not, so pass the JSON Schema with the `json` option (for example `toJsonSchema(schema)` from `@valibot/to-json-schema`), or let `decode` fall back to a generic mapping. The fallback turns every element into text, objects and arrays by the rules of `Xml.toValue`, and your schema validates that. Make the schema accept text where it wants numbers (`v.pipe(v.string(), v.toNumber())`), and list names that must always be arrays in `arrays`.

```ts
Xml.toValue("<o id='7'><i>a</i><i>b</i><note>x</note></o>");
// Ok({ "@id": "7", i: ["a", "b"], note: "x" })
```

## Read it as a tree

`Xml.parse` returns an `Element` and resolves namespaces. Use it when you need to look around, or when the namespace matters. Reading methods match by *local* name, so they do not depend on the prefix a sender chose.

```ts
import * as Xml from "@modus.ts/encoding/Xml";

const doc = Xml.parse(`
  <inv:lote xmlns:inv="urn:inv">
    <inv:factura id="1"><inv:total>9.50</inv:total></inv:factura>
  </inv:lote>`).getOrThrow();

doc.uri;                          // "urn:inv"
const invoice = doc.get("factura")!;
invoice.getAttr("id");            // "1"
invoice.getValue("total");        // "9.50"
doc.find("total")?.value();       // "9.50": searches at any depth
doc.getAll("factura");            // every direct child with that name
```

`get` reads a direct child, `find` searches the whole subtree, `value()` is an element's trimmed text and `getValue(name)` combines `get` and `value`.

## Strict by design

The reader refuses what is dangerous or ambiguous and tells you where.

```ts
Xml.parse("<a><b></a>");
// Err(ParseError): "<b> closed by </a>", line 1, column 7

Xml.parse("<!DOCTYPE a [<!ENTITY x 'y'>]><a>&x;</a>");
// Err(ParseError): DTDs are not accepted
```

- No DTDs. There is no entity expansion and no external entity, so the classic XML attacks have nothing to work with. Only the five predefined entities and character references resolve.
- Well-formedness is enforced: matching tags, one root, valid names and characters, no duplicate attributes.
- Limits: `maxInput` (16 Mi code units) and `maxDepth` (256) apply to every reader. Lower them for untrusted input.
- Every `ParseError` carries `line` and `column`.

## Process large files

Do not load a 500 MB export into memory. [Xml.elements](/api/xml/#elements) reads chunks and yields one matching record at a time. Memory holds one record, not the document.

```ts
import { Result } from "modus.ts";
import * as Xml from "@modus.ts/encoding/Xml";

const total = await Result.gen(async function* () {
  let sum = 0;
  for await (const record of Xml.elements(response.body!, ["lote", "factura"])) {
    const invoice = yield* record; // Err if the document is malformed anywhere
    sum += Number(invoice.getValue("total"));
  }
  return sum;
});
```

The `path` lists element names from the root: `["lote", "factura"]` yields every `factura` directly inside the root `lote`.

- Segments match by local name, whatever prefix the document uses. `"*"` matches any name.
- `{urn:inv}factura` also requires that namespace, `{}factura` requires none and `{*}factura` accepts any.
- A match arrives when its end tag does, with namespaces resolved, including declarations on its ancestors.
- Elements nested inside a match belong to that match and are not emitted separately.
- The whole document is still checked. A well-formedness error anywhere, even in skipped parts, arrives as an `Err` after the records before it. Records you already processed are valid. Treat the file as failed.
- `maxElementSize` bounds one record (16 Mi code units by default). Lower it for untrusted input.

Each record is a normal `Element`, so you can use `Xml.decode` on its text, or read it with `get` and `getAttr`. Chunks can be bytes or strings, split anywhere.

For a stream that you want validated against a schema in one step, use `Xml.decodeAsync(schema, chunks)`. It also supports schemas that validate asynchronously.

## Low-level events

`Xml.events(text)`, `Xml.eventsAsync(chunks)` and `Xml.eventChunks(chunks)` give the raw token stream without a tree: `start`, `end` and `text`. Use them to count or find things in a huge stream without building anything.

```ts
for (const result of Xml.events("<a><b/>hi</a>")) {
  if (!result.ok) break;
  const event = result.value;
  // { type: "start", name: "a", attrs: [] }, { type: "start", name: "b", attrs: [] },
  // { type: "end", name: "b" },
  // { type: "text", text: "hi" }, { type: "end", name: "a" }
}
```

`eventsAsync` yields one event at a time. `eventChunks` yields an array per input chunk, which is faster when you handle many events. Events do not resolve namespaces. Use `parse` or `elements` for that.

## Write canonical XML

Canonical XML 1.0 is the byte-exact form that XML signatures digest. Build elements with the chainable methods and call `canonical()`.

```ts
import * as Xml from "@modus.ts/encoding/Xml";

const order = new Xml.Element("order")
  .attr("id", "7")
  .add(Xml.Element.leaf("total", "9.50"));

order.canonical();
// Ok('<order id="7"><total>9.50</total></order>')
```

The writer sorts namespace declarations before attributes and attributes by name, writes empty elements as a start and end tag, and escapes text and attribute values as the standard requires. So the bytes you digest are the bytes you send, with no general-purpose canonicalizer in between.

It supports prefixed namespace declarations (`xmlns:p`) and unprefixed attributes. Default namespaces and prefixed attributes are refused with a `WriteError` rather than half-supported. An element that came from `Xml.parse` can be written back the same way, within the same limits.
