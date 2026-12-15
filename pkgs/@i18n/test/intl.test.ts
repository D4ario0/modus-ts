import assert from "node:assert/strict";
import { test } from "node:test";
import { Format, Locale } from "@modus.ts/i18n";
import * as format from "@modus.ts/i18n/Format";
import * as locale from "@modus.ts/i18n/Locale";

test("locale matching honors script, extensions, canonical aliases and order", () => {
  assert.equal(Locale, locale);
  const tag = Locale.parse("zh-hant-tw-u-nu-latn")!;
  assert.deepEqual(Locale.fallbackChain(tag), ["zh-Hant-TW-u-nu-latn", "zh-Hant-TW", "zh-Hant", "zh"]);
  assert.equal(Locale.match(["es-EC", "en"], ["en", "ES"]), "ES");
  assert.equal(Locale.match("iw", ["he"]), "he");
  assert.equal(Locale.match("fr", ["en"]), undefined);
  assert.equal(Locale.match("bad_tag", ["en"]), undefined);
  assert.equal(Locale.match(["bad_tag", "en"], ["bad_tag", "en"]), "en");
  assert.equal(Locale.parse("en_US"), undefined);
});

test("formatting accepts explicit locales and host Intl options", () => {
  assert.equal(Format, format);
  const en = new Intl.Locale("en-US");
  assert.equal(Format.number(1234n, en), "1,234");
  assert.equal(Format.number(0.25, en, { style: "percent" }), "25%");
  assert.equal(Format.currency(12.5, "USD", en), "$12.50");
  assert.equal(Format.dateTime(0, en, { timeZone: "UTC", year: "numeric" }), "1970");
  assert.equal(Format.relativeTime(-1, "day", en, { numeric: "auto" }), "yesterday");
  assert.equal(Format.list(["red", "blue"], en), "red and blue");
});

test("Intl failures throw RangeError", () => {
  for (const run of [
    () => Format.currency(1, "invalid", "en"), () => Format.dateTime(new Date(NaN), "en"),
    () => Format.number(1, "en_US"), () => Format.relativeTime(Infinity, "day", "en"),
    () => Format.dateTime(0, "es", { timeZone: "nowhere" }),
  ]) assert.throws(run, RangeError);
});
