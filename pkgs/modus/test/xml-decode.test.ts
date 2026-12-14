import { test, describe } from "node:test";
import assert from "node:assert/strict";
import * as z from "zod";
import * as v from "valibot";
import { Xml } from "../src/index.ts";

const Invoice = z.object({
  "@id": z.coerce.number(),
  info: z.object({ ruc: z.string(), total: z.number(), paid: z.boolean() }),
  line: z.array(z.object({ sku: z.string(), qty: z.number().int(), "@n": z.string().optional() })),
  note: z.string().optional(),
  extra: z.string().nullable().optional(),
});
const DOC = `<?xml version="1.0"?>
<inv id="7">
  <info><ruc>179</ruc><total>10.50</total><paid>true</paid><ignored><deep/></ignored></info>
  <line n="a"><sku>A &amp; B</sku><qty>2</qty></line>
  <junk x="1">zzz</junk>
  <line><sku>C</sku><qty>3</qty></line>
</inv>`;

describe("Xml.decode", () => {
  test("reads the shape from Zod's JSON Schema, converts leaves, collects arrays", () => {
    const r = Xml.decode(Invoice, DOC).unwrap();
    assert.deepEqual(r, {
      "@id": 7,
      info: { ruc: "179", total: 10.5, paid: true },
      line: [{ sku: "A & B", qty: 2, "@n": "a" }, { sku: "C", qty: 3 }],
    });
  });

  test("a single element is still an array, a missing one is empty", () => {
    const S = z.object({ a: z.array(z.string()) });
    assert.deepEqual(Xml.decode(S, "<r><a>1</a></r>").unwrap(), { a: ["1"] });
    assert.deepEqual(Xml.decode(S, "<r/>").unwrap(), { a: [] });
  });

  test("#text carries the text of an element that also has attributes", () => {
    const S = z.object({ price: z.object({ "@cur": z.string(), "#text": z.number() }) });
    assert.deepEqual(Xml.decode(S, '<r><price cur="USD">9.5</price></r>').unwrap(), { price: { "@cur": "USD", "#text": 9.5 } });
  });

  test("validation errors come from the schema, with paths", () => {
    const r = Xml.decode(Invoice, DOC.replace("10.50", "abc"));
    assert.equal(r.isErr() && r.error._tag, "SchemaError");
    assert.match(String((r as any).error.message), /total/);
  });

  test("malformed XML is a ParseError, including in skipped parts", () => {
    const r = Xml.decode(Invoice, "<inv><junk><b></junk></inv>");
    assert.equal(r.isErr() && r.error._tag, "Xml.ParseError");
  });

  test("Valibot works through the shape option", () => {
    const S = v.object({ n: v.pipe(v.number(), v.minValue(1)), tags: v.array(v.string()) });
    const shape = { type: "object", properties: { n: { type: "number" }, tags: { type: "array", items: { type: "string" } } }, required: ["n", "tags"] };
    assert.deepEqual(Xml.decode(S, "<r><n>3</n><tags>a</tags><tags>b</tags></r>", { json: shape }).unwrap(), { n: 3, tags: ["a", "b"] });
    const bad = Xml.decode(S, "<r><n>0</n></r>", { json: shape });
    assert.equal(bad.isErr() && bad.error._tag, "SchemaError");
  });

  test("a schema with no JSON Schema is decoded generically and still validated", () => {
    const S = v.object({
      "@id": v.pipe(v.string(), v.toNumber()),
      tag: v.array(v.string()),
      note: v.string(),
    });
    const xml = '<r id="7"><tag>a</tag><tag>b</tag><note>x</note><ignored/></r>';
    assert.deepEqual(Xml.decode(S, xml, { arrays: ["tag"] }).unwrap(), { "@id": 7, tag: ["a", "b"], note: "x" });
    // a single <tag> is only an array when named in `arrays`
    const one = '<r id="7"><tag>a</tag><note>x</note></r>';
    assert.equal(Xml.decode(S, one).isErr(), true);
    assert.deepEqual(Xml.decode(S, one, { arrays: ["tag"] }).unwrap().tag, ["a"]);
  });

  test("a choice between shapes stays a ShapeError that points at toValue", () => {
    const r = Xml.decode(z.object({ a: z.union([z.string(), z.object({ b: z.string() })]) }), "<r><a>x</a></r>");
    assert.equal(r.isErr() && r.error._tag, "Xml.ShapeError");
  });

  test("matches by local name; namespaces are not resolved", () => {
    const S = z.object({ a: z.string() });
    assert.deepEqual(Xml.decode(S, '<r xmlns:p="u"><p:a>x</p:a></r>').unwrap(), { a: "x" });
    assert.deepEqual(Xml.decode(S, "<r><q:a>x</q:a></r>").unwrap(), { a: "x" }); // undeclared prefix accepted
  });

  test("decodeAsync matches decode for any chunking", async () => {
    const want = Xml.decode(Invoice, DOC).unwrap();
    async function* chunks(n: number) {
      for (let i = 0; i < DOC.length; i += n) yield DOC.slice(i, i + n);
    }
    for (const n of [1, 4, 17, 1000]) {
      assert.deepEqual((await Xml.decodeAsync(Invoice, chunks(n))).unwrap(), want);
    }
  });

  test("agrees with the tree path on the same document", () => {
    const tree = Xml.parse(DOC).unwrap();
    assert.equal(Xml.decode(Invoice, DOC).unwrap().info.ruc, tree.get("info")!.get("ruc")!.value());
  });
});

describe("Xml.shape", () => {
  test("compiles once and is reused, also by decode", () => {
    const a = Xml.shape(Invoice).unwrap();
    assert.equal(Xml.shape(Invoice).unwrap(), a);
    assert.deepEqual(a.decode(DOC).unwrap(), Xml.decode(Invoice, DOC).unwrap());
    assert.equal(a.schema, Invoice);
  });

  test("a choice between shapes is a ShapeError", () => {
    const r = Xml.shape(z.object({ a: z.union([z.string(), z.object({ b: z.string() })]) }));
    assert.equal(r.isErr() && r.error._tag, "Xml.ShapeError");
  });
});

describe("Xml.toValue", () => {
  test("text leaves, attributes, repeats, #text, and arrays", () => {
    assert.equal(Xml.toValue("<a>x</a>").unwrap(), "x");
    assert.equal(Xml.toValue("<a/>").unwrap(), "");
    assert.deepEqual(Xml.toValue('<o id="7" xmlns:p="u"><p:i>a</p:i><i>b</i><n>x</n><e/></o>').unwrap(), {
      "@id": "7",
      i: ["a", "b"],
      n: "x",
      e: "",
    });
    assert.deepEqual(Xml.toValue('<p c="USD"> 9.5 </p>').unwrap(), { "@c": "USD", "#text": "9.5" });
    assert.deepEqual(Xml.toValue("<r><i>a</i></r>", { arrays: ["i"] }).unwrap(), { i: ["a"] });
  });

  test("elements named __proto__ or constructor are ordinary keys", () => {
    const value = Xml.toValue("<r><__proto__><x>1</x></__proto__><constructor>c</constructor><constructor>d</constructor></r>").unwrap() as Record<string, unknown>;
    assert.equal(Object.getPrototypeOf(value), Object.prototype);
    assert.deepEqual(Object.keys(value), ["__proto__", "constructor"]);
    assert.deepEqual(Object.getOwnPropertyDescriptor(value, "__proto__")!.value, { x: "1" });
    assert.deepEqual(value.constructor, ["c", "d"]);
    assert.equal(({} as any).x, undefined);
  });

  test("async equals sync for any chunking, and errors are ParseErrors", async () => {
    const xml = '<o id="7"><i>a</i><i>b</i><n>x &amp; y</n></o>';
    async function* chunks(n: number) {
      for (let i = 0; i < xml.length; i += n) yield xml.slice(i, i + n);
    }
    for (const n of [1, 3, 100]) assert.deepEqual((await Xml.toValueAsync(chunks(n))).unwrap(), Xml.toValue(xml).unwrap());
    const bad = Xml.toValue("<a><b></a>");
    assert.equal(bad.isErr() && bad.error._tag, "Xml.ParseError");
  });
});
