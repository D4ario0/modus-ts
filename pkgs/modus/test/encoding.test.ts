import { test } from "node:test";
import assert from "node:assert/strict";
import { Result, Base64, Json, Utf8 } from "../src/index.ts";

test("base64 roundtrip + padding", () => {
  assert.deepEqual(Base64.encode("hi?>"), "aGk/Pg==");
  const r = Base64.decodeStr("aGk/Pg==");
  assert.ok(Result.isOk(r) && r.value === "hi?>");
});

test("base64 rejects garbage", () => {
  const r = Base64.decode("not base64!!");
  assert.ok(Result.isError(r) && r.error._tag === "Base64.DecodeError");
});

test("base64 non-utf8 bytes -> decodeStr errs", () => {
  const r = Base64.decodeStr(Base64.encode(new Uint8Array([0xff, 0xfe])));
  assert.ok(Result.isError(r));
});

test("base64url: unpadded, url-safe alphabet", () => {
  assert.equal(Base64.encodeUrl("hi?>"), "aGk_Pg");
  const r = Base64.decodeStrUrl("aGk_Pg");
  assert.ok(Result.isOk(r) && r.value === "hi?>");
  assert.ok(Result.isError(Base64.decodeUrl("aGk/Pg==")));
});

test("json", () => {
  assert.ok(Result.isOk(Json.parse('{"a":1}')));
  assert.ok(Result.isError(Json.parse("{")));
  assert.ok(Result.isError(Json.stringify(1n)));
  assert.ok(Result.isError(Json.stringify(undefined)));
  const cyc: any = {}; cyc.self = cyc;
  assert.ok(Result.isError(Json.stringify(cyc)));
});

import { Hex } from "../src/index.ts";

test("hex", () => {
  assert.equal(Hex.encode("hi"), "6869");
  assert.deepEqual(Hex.decodeStr("6869").unwrap(), "hi");
  assert.ok(Result.isOk(Hex.decode("DEADbeef")));
  assert.ok(Result.isError(Hex.decode("abc")));
  assert.ok(Result.isError(Hex.decode("zz")));
  assert.equal(Hex.random(8).length, 16);
  assert.equal(Hex.random(70_000).length, 140_000);
  assert.equal(Hex.random(0), "");
  assert.throws(() => Hex.random(-1), RangeError);
});

import { Toml } from "../src/index.ts";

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
  assert.ok(Result.isOk(r));
  const t = r.unwrap() as any;
  assert.equal(t.port, 8080);
  assert.ok(t.d instanceof Date);
  assert.equal(t.local, "07:32:00");
  assert.deepEqual(t.server.hosts, ["a", "b"]);
  assert.equal(t.server.inline.n.m, 2);
  assert.equal(t.items.length, 2);
});

test("toml errors carry position", () => {
  const r = Toml.parse("a = 1\nb = ");
  assert.ok(Result.isError(r) && r.error._tag === "Toml.ParseError");
  if (Result.isError(r)) assert.match(r.error.message, /line 2/);
  assert.ok(Result.isError(Toml.parse("a = 1\na = 2")));
  assert.ok(Result.isError(Toml.parse("[t]\n[t]")));
  assert.ok(Result.isError(Toml.parse("n = 9007199254740993")));
});

import * as Yaml from "../src/encoding/Yaml.ts";

test("yaml", () => {
  assert.deepEqual(Yaml.parse("a: 1\nb: [x, y]").unwrap(), { a: 1, b: ["x", "y"] });
  const bad = Yaml.parse("a: [1,");
  assert.ok(Result.isError(bad) && bad.error._tag === "Yaml.ParseError");
  assert.ok(Result.isError(Yaml.parse("a: 1\n---\nb: 2")));
  assert.deepEqual(Yaml.parseAll("a: 1\n---\nb: 2").unwrap(), [{ a: 1 }, { b: 2 }]);
  assert.ok(Result.isError(Yaml.parseAll("a: [1,")));
  assert.equal(Yaml.stringify({ a: [1, 2] }).unwrap(), "a:\n  - 1\n  - 2\n");
  assert.equal(Yaml.parse("").unwrap(), null);
});

test("utf8: encode, strict decode", () => {
  assert.deepEqual(Utf8.encode("hé😀"), new TextEncoder().encode("hé😀"));
  assert.equal(Utf8.decode(Utf8.encode("hé😀")).unwrap(), "hé😀");
  assert.equal(Utf8.decode(new Uint8Array()).unwrap(), "");
  const bad = Utf8.decode(new Uint8Array([0x61, 0xff]));
  assert.ok(Result.isError(bad) && bad.error._tag === "Utf8.DecodeError");
  assert.ok(Result.isError(Utf8.decode(new Uint8Array([0xf0, 0x9f])))); // truncated
});

test("base64/hex string helpers agree with Utf8 + the byte codec", () => {
  const bytes = Utf8.encode("hé");
  assert.equal(Base64.encode("hé"), Base64.encode(bytes));
  assert.equal(Base64.encode("hé"), "aMOp");
  assert.equal(Base64.decodeStr("aMOp").unwrap(), "hé");
  assert.ok(Result.isError(Base64.decodeStr(Base64.encode(new Uint8Array([0xff])))));
});

import * as zYaml from "zod";
import * as vYaml from "valibot";

test("Yaml.decode validates parsed YAML with any Standard Schema", async () => {
  const Z = zYaml.object({ port: zYaml.number(), hosts: zYaml.array(zYaml.string()) });
  assert.deepEqual(Yaml.decode(Z, "port: 8080\nhosts: [a, b]").unwrap(), { port: 8080, hosts: ["a", "b"] });
  const V = vYaml.object({ port: vYaml.number() });
  assert.deepEqual(Yaml.decode(V, "port: 1").unwrap(), { port: 1 });

  const wrong = Yaml.decode(Z, "port: high\nhosts: []");
  assert.ok(Result.isError(wrong) && wrong.error._tag === "SchemaError" && /port/.test(wrong.error.message));
  const broken = Yaml.decode(Z, "port: [");
  assert.ok(Result.isError(broken) && broken.error._tag === "Yaml.ParseError");

  assert.deepEqual((await Yaml.decodeAsync(Z, "port: 2\nhosts: []")).unwrap(), { port: 2, hosts: [] });
  assert.deepEqual(Yaml.decodeAll(vYaml.object({ n: vYaml.number() }), "n: 1\n---\nn: 2").unwrap(), [{ n: 1 }, { n: 2 }]);
  const second = Yaml.decodeAll(vYaml.object({ n: vYaml.number() }), "n: 1\n---\nn: x");
  assert.ok(Result.isError(second) && second.error._tag === "SchemaError");
});

import * as JsonDecode from "../src/encoding/Json.ts";
import * as TomlDecode from "../src/encoding/Toml.ts";

test("Json.decode and Toml.decode validate with any Standard Schema", async () => {
  const Z = zYaml.object({ port: zYaml.number() });
  const V = vYaml.object({ port: vYaml.number() });
  assert.deepEqual(JsonDecode.decode(Z, '{"port":8080}').unwrap(), { port: 8080 });
  assert.deepEqual(TomlDecode.decode(V, "port = 8080").unwrap(), { port: 8080 });
  assert.deepEqual((await JsonDecode.decodeAsync(V, '{"port":1}')).unwrap(), { port: 1 });
  assert.deepEqual((await TomlDecode.decodeAsync(Z, "port = 2")).unwrap(), { port: 2 });

  const badJson = JsonDecode.decode(Z, "{");
  assert.ok(Result.isError(badJson) && badJson.error._tag === "Json.JsonError");
  const badToml = TomlDecode.decode(Z, "port =");
  assert.ok(Result.isError(badToml) && badToml.error._tag === "Toml.ParseError");
  const rejected = JsonDecode.decode(Z, '{"port":"x"}');
  assert.ok(Result.isError(rejected) && rejected.error._tag === "SchemaError" && /port/.test(rejected.error.message));
  const rejectedToml = TomlDecode.decode(V, 'port = "x"');
  assert.ok(Result.isError(rejectedToml) && rejectedToml.error._tag === "SchemaError");
});

test("plain encoders compose with fallible decoders using map", () => {
  const encoded: string = Base64.encode(Utf8.encode("hi"));
  assert.equal(Base64.decode(encoded).map(Hex.encode).unwrap(), "6869");
  assert.ok(Base64.decode("!").map(Hex.encode).isErr());
});
