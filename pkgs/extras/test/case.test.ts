import assert from "node:assert/strict";
import { test } from "node:test";
import { Str, isPanic } from "modus.ts";
import * as Case from "@modus.ts/extras/Case";

test("case helpers compose with core strings", () => {
  const key: string = Case.snakeCase(Str.trim("  HTTPServer "));
  assert.equal(key, "http_server");
  const labels: string[] = ["HTTPServer", "Año Nuevo"].map(Case.toKebabCase);
  assert.deepEqual(labels, ["http-server", "año-nuevo"]);
  assert.equal(Case.titleCase("HTTPServer_árbol"), "Http Server Árbol");
  assert.equal(Case.kebabCase("Año Nuevo"), "año-nuevo");
});

test("word boundaries, acronyms, numeric groups and custom transforms", () => {
  assert.equal(Case.noCase(" XMLParser.e\u0301Name "), "xml parser e\u0301 name");
  assert.equal(Case.camelCase("HTTP_status-code"), "httpStatusCode");
  assert.equal(Case.pascalCase("user id"), "UserId");
  assert.equal(Case.kebabCase("fooBar"), "foo-bar");
  assert.equal(Case.configCase("api-v2 xml"), "API_V2_XML");
  assert.equal(Case.constantCase("api-v2 xml"), "API_V_2_XML");
  assert.equal(Case.noCase("a:b", {
    stripRegExp: /:/g, delimiter: "/", transform: (word, i) => i + word,
  }), "0a/1b");
  assert.throws(() => Case.noCase("a", { transform: () => { throw Error("bug"); } }), isPanic);
});

test("words preserve spelling and separate numeric runs", () => {
  assert.deepEqual(Case.words("HTTPServer2026.fooBar_42px"),
    ["HTTP", "Server", "2026", "foo", "Bar", "42", "px"]);
  assert.deepEqual(Case.words("Año e\u0301Name 東京"), ["Año", "e\u0301", "Name", "東京"]);
  assert.deepEqual(Case.words("-- 😃"), []);
});

test("slug validation allows single internal separators", () => {
  for (const v of ["a", "123", "a-b_c2"]) assert.ok(Case.isSlug(v));
  for (const v of ["", "-a", "a_", "a--b", "a_-b", "A", "a b", "año"]) assert.ok(!Case.isSlug(v));
});

test("slugify folds accents and compatibility forms and is idempotent", () => {
  for (const [input, expected] of [
    ["Año Nuevo", "ano-nuevo"], ["HTTPServer2026", "http-server-2026"],
    ["  ¡Hola, Mundo!  ", "hola-mundo"], ["ＡＢＣ", "abc"],
    ["a東京b", "a-b"], ["東京", ""], ["", ""], ["v2_API", "v-2-api"],
  ]) {
    const slug = Case.slugify(input);
    assert.equal(slug, expected);
    assert.ok(slug === "" || Case.isSlug(slug));
    assert.equal(Case.slugify(slug), slug);
  }
});
