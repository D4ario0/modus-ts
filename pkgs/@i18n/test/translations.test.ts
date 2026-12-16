import assert from "node:assert/strict";
import { unwrapError } from "modus.ts/testing";
import { isPanic } from "modus.ts/Result";
import { test } from "node:test";
import { Translations } from "@modus.ts/i18n";
import * as NamedTuple from "@modus.ts/data-structures/NamedTuple";

const i18n = Translations.make({
  welcome: { en: "Welcome", es: "Bienvenido" },
  greet: { en: "Hello, {name}", es: "Hola, {name}" },
  items: {
    en: { one: "{count} item", other: "{count} items" },
    es: { one: "{count} artículo", other: "{count} artículos" },
  },
}).getOrThrow();

test("locales are plain objects that destructure", () => {
  const { welcome, greet, items } = i18n.es;
  assert.equal(welcome, "Bienvenido");
  assert.equal(greet({ name: "Ana" }), "Hola, Ana");
  assert.equal(items({ count: 1 }), "1 artículo");
  assert.equal(items({ count: 1234 }), "1234 artículos".replace("1234", new Intl.NumberFormat("es").format(1234)));
  assert.equal(i18n.en.items({ count: 2 }), "2 items");
});

test("runtime tags match the closest locale (invalid ones use the default), keeping the requested number format", () => {
  const ec = i18n.for("es-EC");
  assert.equal(ec.welcome, "Bienvenido");
  const fr = i18n.for("fr-FR");
  assert.equal(fr.welcome, "Welcome");
  assert.equal(fr.items({ count: 1234.5 }), new Intl.NumberFormat("fr-FR").format(1234.5) + " items");
  assert.equal(i18n.for("en_US").welcome, "Welcome");
});

test("invalid definitions return a TranslationsError", () => {
  const kind = (result: Parameters<typeof unwrapError>[0]) => (unwrapError(result) as Translations.TranslationsError).kind;
  assert.equal(kind(Translations.make({ a: { en: "{x}", es: "{y}" } })), "PlaceholderMismatch");
  assert.equal(kind(Translations.make({ a: { en: "{x" , es: "x" } })), "InvalidMessage");
  assert.equal(kind(Translations.make({ a: { en: "x", EN: "y" } as never })), "InvalidLocale");
  assert.equal(kind(Translations.make({ a: { en: { one: "x" }, es: "y" } as never })), "InvalidMessage");
  assert.equal(kind(Translations.make({ a: { en: "x" } }, { fallback: "de" as never })), "UnknownFallback");
  // @ts-expect-error es is missing for b
  assert.equal(kind(Translations.make({ a: { en: "x", es: "y" }, b: { en: "z" } })), "MissingTranslation");
});

test("calling a message without the values the types require is a defect", () => {
  const untyped = i18n.es as unknown as Record<string, (values?: object) => string>;
  assert.throws(() => untyped.greet({}), isPanic);
  assert.throws(() => untyped.items({}), isPanic);
  assert.throws(() => untyped.items({ count: Number.NaN }), isPanic);
});

if (false) {
  // @ts-expect-error missing name
  i18n.es.greet({});
  // @ts-expect-error count is required
  i18n.es.items({});
  // @ts-expect-error plain messages are strings
  i18n.es.welcome();
  // @ts-expect-error unknown locale
  i18n.de;
}

test("named tuples keep locales flat and side by side", () => {
  const Text = NamedTuple.define("en", "es");
  const tuples = Translations.make({
    welcome: Text.make("Welcome", "Bienvenido"),
    greet: Text.make("Hello, {name}", "Hola, {name}"),
    items: Text.make({ one: "{count} item", other: "{count} items" }, { one: "{count} artículo", other: "{count} artículos" }),
  }).getOrThrow();
  const welcome = Text.make("Welcome", "Bienvenido");
  assert.equal(welcome.es, welcome[1]);
  assert.equal(tuples.es.welcome, "Bienvenido");
  assert.equal(tuples.en.greet({ name: "Ana" }), "Hello, Ana");
  assert.equal(tuples.es.items({ count: 2 }), "2 artículos");
  assert.equal(tuples.for("es-EC").welcome, "Bienvenido");
  // @ts-expect-error name is required
  if (false) tuples.es.greet({});
});

test("store notifies subscribers when the locale changes", () => {
  const locale = i18n.store("es");
  const seen: string[] = [];
  const stop = locale.subscribe(t => seen.push(t.welcome));
  const first = locale.current;
  assert.equal(locale.current, first);
  locale.set("en");
  locale.set("en");
  assert.equal(locale.locale, "en");
  locale.set("en_US");
  assert.equal(locale.locale, "en");
  assert.equal(locale.current.greet({ name: "Ana" }), "Hello, Ana");
  locale.set("es");
  assert.equal(locale.current, first);
  stop();
  locale.set("en");
  assert.deepEqual(seen, ["Bienvenido", "Welcome", "Bienvenido"]);
  assert.equal(i18n.store().current.welcome, "Welcome");
});
