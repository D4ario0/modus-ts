import { test } from "node:test";
import assert from "node:assert/strict";
import { Base64, Json, Utf8 } from "@modus.ts/encoding";

test("base64 roundtrip + padding", () => {
  assert.deepEqual(Base64.encode("hi?>"), "aGk/Pg==");
  const r = Base64.decodeStr("aGk/Pg==");
  assert.ok(r.isOk() && r.value === "hi?>");
});

test("base64 rejects garbage", () => {
  const r = Base64.decode("not base64!!");
  assert.ok(r.isError() && r.error._tag === "Base64.DecodeError");
});

test("base64 non-utf8 bytes -> decodeStr errs", () => {
  const r = Base64.decodeStr(Base64.encode(new Uint8Array([0xff, 0xfe])));
  assert.ok(r.isError());
});

test("base64url: unpadded, url-safe alphabet", () => {
  assert.equal(Base64.encodeUrl("hi?>"), "aGk_Pg");
  const r = Base64.decodeStrUrl("aGk_Pg");
  assert.ok(r.isOk() && r.value === "hi?>");
  assert.ok(Base64.decodeUrl("aGk/Pg==").isError());
});

test("json", () => {
  assert.ok(Json.parse('{"a":1}').isOk());
  assert.ok(Json.parse("{").isError());
  assert.ok(Json.stringify(1n).isError());
  assert.ok(Json.stringify(undefined).isError());
  const cyc: any = {}; cyc.self = cyc;
  assert.ok(Json.stringify(cyc).isError());
});

import { Hex } from "@modus.ts/encoding";

test("hex", () => {
  assert.equal(Hex.encode("hi"), "6869");
  assert.deepEqual(Hex.decodeStr("6869").getOrThrow(), "hi");
  assert.ok(Hex.decode("DEADbeef").isOk());
  assert.ok(Hex.decode("abc").isError());
  assert.ok(Hex.decode("zz").isError());
  assert.equal(Hex.random(8).getOrThrow().length, 16);
  assert.equal(Hex.random(70_000).getOrThrow().length, 140_000);
  assert.equal(Hex.random(0).getOrThrow(), "");
  assert.ok(Hex.random(-1).isError());
});

import { Toml } from "@modus.ts/encoding";

test("toml", () => {
  const r = Toml.parse(`
title = "x"
port = 8_080
on = true
d = 1979-05-27T07:32:00Z
local = 07:32
[server]
hosts = ["a", 'b']
inline = { k = 1, n.m = 2 }
[[items]]
id = 1
[[items]]
id = 2
`);
  assert.ok(r.isOk());
  const t = r.getOrThrow() as any;
  assert.equal(t.port, 8080);
  assert.ok(t.d instanceof Date);
  assert.equal(t.local, "07:32:00");
  assert.deepEqual(t.server.hosts, ["a", "b"]);
  assert.equal(t.server.inline.n.m, 2);
  assert.equal(t.items.length, 2);
});

test("toml errors carry position", () => {
  const r = Toml.parse("a = 1\nb = ");
  assert.ok(r.isError() && r.error._tag === "Toml.ParseError");
  if (r.isError()) assert.match(r.error.message, /line 2/);
  assert.ok(Toml.parse("a = 1\na = 2").isError());
  assert.ok(Toml.parse("[t]\n[t]").isError());
  assert.ok(Toml.parse("n = 9007199254740993").isError());
});

import * as Yaml from "@modus.ts/encoding/Yaml";

test("yaml", () => {
  assert.deepEqual(Yaml.parse("a: 1\nb: [x, y]").getOrThrow(), { a: 1, b: ["x", "y"] });
  const bad = Yaml.parse("a: [1,");
  assert.ok(bad.isError() && bad.error._tag === "Yaml.ParseError");
  assert.ok(Yaml.parse("a: 1\n---\nb: 2").isError());
  assert.deepEqual(Yaml.parseAll("a: 1\n---\nb: 2").getOrThrow(), [{ a: 1 }, { b: 2 }]);
  assert.ok(Yaml.parseAll("a: [1,").isError());
  assert.equal(Yaml.stringify({ a: [1, 2] }).getOrThrow(), "a:\n  - 1\n  - 2\n");
  assert.equal(Yaml.parse("").getOrThrow(), null);
});

test("utf8: encode, strict decode", () => {
  assert.deepEqual(Utf8.encode("hé😀"), new TextEncoder().encode("hé😀"));
  assert.equal(Utf8.decode(Utf8.encode("hé😀")).getOrThrow(), "hé😀");
  assert.equal(Utf8.decode(new Uint8Array()).getOrThrow(), "");
  const bad = Utf8.decode(new Uint8Array([0x61, 0xff]));
  assert.ok(bad.isError() && bad.error._tag === "Utf8.DecodeError");
  assert.ok(Utf8.decode(new Uint8Array([0xf0, 0x9f])).isError()); // truncated
});

test("base64/hex string helpers agree with Utf8 + the byte codec", () => {
  const bytes = Utf8.encode("hé");
  assert.equal(Base64.encode("hé"), Base64.encode(bytes));
  assert.equal(Base64.encode("hé"), "aMOp");
  assert.equal(Base64.decodeStr("aMOp").getOrThrow(), "hé");
  assert.ok(Base64.decodeStr(Base64.encode(new Uint8Array([0xff]))).isError());
});

import * as zYaml from "zod";
import * as vYaml from "valibot";

test("Yaml.decode validates parsed YAML with any Standard Schema", async () => {
  const Z = zYaml.object({ port: zYaml.number(), hosts: zYaml.array(zYaml.string()) });
  assert.deepEqual(Yaml.decode(Z, "port: 8080\nhosts: [a, b]").getOrThrow(), { port: 8080, hosts: ["a", "b"] });
  const V = vYaml.object({ port: vYaml.number() });
  assert.deepEqual(Yaml.decode(V, "port: 1").getOrThrow(), { port: 1 });

  const wrong = Yaml.decode(Z, "port: high\nhosts: []");
  assert.ok(wrong.isError() && wrong.error._tag === "SchemaError" && /port/.test(wrong.error.message));
  const broken = Yaml.decode(Z, "port: [");
  assert.ok(broken.isError() && broken.error._tag === "Yaml.ParseError");

  assert.deepEqual((await Yaml.decodeAsync(Z, "port: 2\nhosts: []")).getOrThrow(), { port: 2, hosts: [] });
  assert.deepEqual(Yaml.decodeAll(vYaml.object({ n: vYaml.number() }), "n: 1\n---\nn: 2").getOrThrow(), [{ n: 1 }, { n: 2 }]);
  const second = Yaml.decodeAll(vYaml.object({ n: vYaml.number() }), "n: 1\n---\nn: x");
  assert.ok(second.isError() && second.error._tag === "SchemaError");
});

import * as JsonDecode from "@modus.ts/encoding/Json";
import * as TomlDecode from "@modus.ts/encoding/Toml";

test("Json.decode and Toml.decode validate with any Standard Schema", async () => {
  const Z = zYaml.object({ port: zYaml.number() });
  const V = vYaml.object({ port: vYaml.number() });
  assert.deepEqual(JsonDecode.decode(Z, '{"port":8080}').getOrThrow(), { port: 8080 });
  assert.deepEqual(TomlDecode.decode(V, "port = 8080").getOrThrow(), { port: 8080 });
  assert.deepEqual((await JsonDecode.decodeAsync(V, '{"port":1}')).getOrThrow(), { port: 1 });
  assert.deepEqual((await TomlDecode.decodeAsync(Z, "port = 2")).getOrThrow(), { port: 2 });

  const badJson = JsonDecode.decode(Z, "{");
  assert.ok(badJson.isError() && badJson.error._tag === "Json.JsonError");
  const badToml = TomlDecode.decode(Z, "port =");
  assert.ok(badToml.isError() && badToml.error._tag === "Toml.ParseError");
  const rejected = JsonDecode.decode(Z, '{"port":"x"}');
  assert.ok(rejected.isError() && rejected.error._tag === "SchemaError" && /port/.test(rejected.error.message));
  const rejectedToml = TomlDecode.decode(V, 'port = "x"');
  assert.ok(rejectedToml.isError() && rejectedToml.error._tag === "SchemaError");
});

test("plain encoders compose with fallible decoders using map", () => {
  const encoded: string = Base64.encode(Utf8.encode("hi"));
  assert.equal(Base64.decode(encoded).map(Hex.encode).getOrThrow(), "6869");
  assert.ok(Base64.decode("!").map(Hex.encode).isError());
});

test("YAML streams round-trip and unsupported values return tagged errors", () => {
  const docs = [{ version: "1" }, ["true", false]];
  assert.deepEqual(Yaml.parseAll(Yaml.stringifyAll(docs).getOrThrow()).getOrThrow(), docs);
  const bad = Yaml.stringify({ id: 1n });
  assert.ok(bad.isError() && bad.error._tag === "Yaml.StringifyError");
  assert.ok(Yaml.parse("port: !custom 8080").isError());
  assert.deepEqual(Yaml.parse("port: !!str 8080").getOrThrow(), { port: "8080" });
});
