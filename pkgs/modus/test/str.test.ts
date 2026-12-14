import assert from "node:assert/strict";
import { test } from "node:test";
import { Str } from "modus-ts";
import * as direct from "modus-ts/str";

test("package exports and plain composition", () => {
  assert.equal(direct.trim, Str.trim);
  const literal: "ab" = Str.concat("a", "b");
  assert.equal(literal, "ab");
  assert.equal(Str.at("abc", -1)?.toUpperCase(), "C");
  assert.equal(Str.at("", 0) ?? "missing", "missing");
});

test("predicates and comparisons", () => {
  assert.equal(Str.isString(1), false);
  assert.ok(Str.isEmpty(Str.empty));
  assert.ok(Str.isNonEmpty(" "));
  assert.ok(!Str.hasNonWhitespace("\t\u00a0"));
  assert.ok(Str.hasNonWhitespace(" x"));
  assert.equal(Str.compare("z", "aa"), 1);
  assert.equal(Str.localeCompare("2", "10", "en", { numeric: true }), -1);
  assert.ok(Str.startsWith("abc", "b", 1));
  assert.ok(Str.endsWith("abc", "b", 2));
  assert.ok(Str.includes("abc", "bc"));
});

test("offsets count UTF-16 units and misses return undefined", () => {
  assert.equal(Str.length("😃"), 2);
  assert.equal(Str.at("abc", -1), "c");
  assert.equal(Str.charCodeAt("😃", 0), 0xd83d);
  assert.equal(Str.codePointAt("😃", 0), 0x1f603);
  assert.equal(Str.charAt("\0", 0), "\0");
  for (const r of [Str.at("", 0), Str.charAt("a", -1), Str.charCodeAt("", 0), Str.codePointAt("a", 1)]) {
    assert.equal(r, undefined);
  }
});

test("search, captures and replacement", () => {
  assert.equal(Str.indexOf("aba", "x"), undefined);
  assert.equal(Str.lastIndexOf("aba", "a"), 2);
  assert.equal(Str.search("a1", /\d/), 1);
  assert.equal(Str.match("a1", /(\d)/)?.[1], "1");
  const miss = Str.match("", /a/);
  assert.equal(miss, undefined);
  assert.equal(Str.search("a", /b/), undefined);
  assert.equal(Str.lastIndexOf("a", "b"), undefined);
  assert.equal(Str.indexOf("abc", "a"), 0);
  assert.deepEqual(Array.from(Str.matchAll("aba", /a/g), m => m.index), [0, 2]);
  assert.equal(Str.replace("aba", "a", "x"), "xba");
  assert.equal(Str.replaceAll("aba", "a", "x"), "xbx");
  assert.deepEqual(Str.split("", ""), [""]);
  assert.deepEqual(Str.split("a,b", /,(-)?/), ["a", "", "b"]);
  assert.deepEqual(Str.split("a,b;", /[,;]/), ["a", "b", ""]);
});

test("slicing, padding and repetition", () => {
  for (const n of [-1, 0, 0.8, NaN]) {
    assert.equal(Str.takeLeft("abc", n), "");
    assert.equal(Str.takeRight("abc", n), "");
  }
  assert.equal(Str.takeRight("abc", 1.9), "c");
  assert.equal(Str.takeLeft("abc", Infinity), "abc");
  assert.equal(Str.slice("abc", -2), "bc");
  assert.equal(Str.substring("abc", 2, 0), "ab");
  assert.equal(Str.padStart("1", 3, "0"), "001");
  assert.equal(Str.padEnd("1", 2), "1 ");
  assert.equal(Str.repeat("ab", 2), "abab");
});

test("Unicode normalization, casing and repair", () => {
  assert.ok(!Str.isWellFormed("\ud800"));
  assert.equal(Str.toWellFormed("\ud800"), "�");
  assert.equal(Str.normalize("e\u0301"), "é");
  assert.equal(Str.capitalize("𐐨foo"), "𐐀foo");
  assert.equal(Str.uncapitalize("𐐀foo"), "𐐨foo");
  assert.equal(Str.toLocaleLowerCase("İ", "tr"), "i");
  assert.equal(Str.toLocaleUpperCase("i", "tr"), "İ");
});

test("line endings and margins survive mixed input", () => {
  const v = "  |a\r\n\r\t|b\n  c\n";
  assert.deepEqual([...Str.linesIterator(v)], ["  |a", "", "\t|b", "  c"]);
  assert.equal([...Str.linesWithSeparators(v)].join(""), v);
  assert.deepEqual([...Str.linesIterator("")], []);
  assert.equal(Str.stripMargin(v), "a\r\n\rb\n  c\n");
  assert.equal(Str.stripMarginWith(" #x\n # y", "#"), "x\n y");
});

test("ASCII digits and missing digit lookups", () => {
  assert.ok(Str.isDigits("009"));
  for (const v of ["", "-1", "1.2", "7\n", "９", "٣"]) assert.ok(!Str.isDigits(v));
  assert.equal(Str.digitAt("09", 0), 0);
  assert.equal(Str.digitAt("09", 1), 9);
  for (const index of [-1, 1, 0.5, NaN]) {
    const r = Str.digitAt("5", index);
    assert.equal(r, undefined);
  }
  for (const v of ["/", ":", "a", "９"]) {
    const r = Str.digitAt("0" + v, 1);
    assert.equal(r, undefined);
  }
});
