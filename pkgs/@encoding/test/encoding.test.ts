import { test } from "node:test";
import assert from "node:assert/strict";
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

import * as JsonDecode from "modus.ts/Json";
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

test("YAML streams round-trip and unsupported values return tagged errors", () => {
  const docs = [{ version: "1" }, ["true", false]];
  assert.deepEqual(Yaml.parseAll(Yaml.stringifyAll(docs).getOrThrow()).getOrThrow(), docs);
  const bad = Yaml.stringify({ id: 1n });
  assert.ok(bad.isError() && bad.error._tag === "Yaml.StringifyError");
  assert.ok(Yaml.parse("port: !custom 8080").isError());
  assert.deepEqual(Yaml.parse("port: !!str 8080").getOrThrow(), { port: "8080" });
});
