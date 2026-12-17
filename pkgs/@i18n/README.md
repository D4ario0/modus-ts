# @modus.ts/i18n

Typed translations, a reactive locale, locale matching and Intl formatting. It builds on
[`modus.ts`](../core) 1.1.0 and `@modus.ts/data-structures`, which are peer dependencies:

```sh
pnpm add @modus.ts/i18n modus.ts @modus.ts/data-structures
```

```ts
import { Translations } from "@modus.ts/i18n";

const i18n = Translations.make({
  welcome: { en: "Welcome", es: "Bienvenido" },
  greet: { en: "Hello, {name}", es: "Hola, {name}" },
  items: {
    en: { one: "{count} item", other: "{count} items" },
    es: { one: "{count} artículo", other: "{count} artículos" },
  },
}).getOrThrow();

const { welcome, greet, items } = i18n.es;
welcome;                // "Bienvenido"
greet({ name: "Ana" }); // "Hola, Ana"
items({ count: 3 });    // "3 artículos"

i18n.for("es-EC").welcome; // runtime tag; unmatched or invalid ones use the default locale
```

## Rules

- Every message needs every locale, and placeholders must match across locales. Both are
  compile-time errors. `make` also checks them at runtime and returns a `TranslationsError`
  (`kind`: `InvalidLocale`, `UnknownFallback`, `MissingTranslation`, `InvalidMessage`,
  `PlaceholderMismatch`), which matters for definitions loaded from JSON. Use `.getOrThrow()`
  for literals you control.
- A message without placeholders is a string. Any other message is a typed function, so
  `greet({})` and `i18n.de` do not compile.
- Plural messages take `count` and an `other` form. Plural rules follow the translation's language,
  and numbers follow the requested locale (`i18n.for("fr-FR")` formats with `fr-FR`).
- The default locale is the first one defined. Pass `{ fallback: "en" }` as the second argument
  to choose another.
- `make` returns a `Result`. Message functions are plain. Calling one without the values the
  types require is a bug and raises a `Panic`. Runtime tags that are invalid or unmatched use the default locale.

## Reactive locale

`i18n.store(tag?)` returns a store for the active locale. It is built on core's
[`Ref`](../core/src/Ref/Ref.ts):

```ts
const locale = i18n.store("es");
const stop = locale.subscribe(t => render(t.welcome)); // runs now, then on each change
locale.set("en");                                      // notifies subscribers
locale.current.greet({ name: "Ana" });                 // "Hello, Ana"
locale.locale;                                         // "en", the canonical tag last requested
stop();
```

- `current` is the typed dictionary. It keeps the same reference until the locale changes, and
  setting the same locale again does not notify.
- `set` returns the new dictionary. Unmatched or invalid tags select the default locale.
- `subscribe` follows the Svelte store contract, so `$locale.welcome` works as is.
- React: `useSyncExternalStore(locale.subscribe, () => locale.current)`.
- Vue and Solid: copy `current` into a ref or signal from `subscribe`.

## Named tuples

Define the locales once and write each message as a flat row. Rows are arrays, so
`welcome.es === welcome[1]`, and the locales come from the tuple's field names:

```ts
import * as NamedTuple from "@modus.ts/data-structures/NamedTuple";

const Text = NamedTuple.define("en", "es");
const i18n = Translations.make({
  welcome: Text.make("Welcome", "Bienvenido"),
  greet: Text.make("Hello, {name}", "Hola, {name}"),
}).getOrThrow();
i18n.es.greet({ name: "Ana" }); // "Hola, Ana"
```

Objects and named tuples can be mixed, and the checks are the same. Prefer objects when there are
many locales, because each value is labeled. A tuple row gets its names only from the `define`
call, and `Object.entries(row)` yields positions. Use `NamedTuple.toRecord(row)` for `{ en, es }`.

## Locale and Format

`Locale.parse`, `Locale.fallbackChain` and `Locale.match(preferred, available)` canonicalize tags
and pick the closest available locale. `parse` returns `undefined` for an invalid tag, and `match`
skips invalid tags.

`Format.number`, `currency`, `dateTime`, `relativeTime` and `list` wrap `Intl` with an explicit
locale and return `Result<string, FormatError>`. A malformed locale, currency code or time zone
is a `FormatError` whose `cause` is the `RangeError` from `Intl`.

```ts
import { Format } from "@modus.ts/i18n";

Format.currency(12.5, "USD", "en-US"); // Ok("$12.50")
```
