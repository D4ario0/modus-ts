/**
 * Define typed messages and plurals, resolve fallback locales and subscribe to language changes.
 * Each message must provide the same placeholders across locales.
 * @example
 * ```ts
 * import { Translations } from "@modus.ts/i18n";
 * const catalog = Translations.make({
 *   welcome: { en: "Welcome", es: "Bienvenido" },
 *   greet: { en: "Hello, {name}", es: "Hola, {name}" },
 * });
 * if (catalog.ok) {
 *   const { welcome, greet } = catalog.value.es;
 *   greet({ name: "Ana" }); // "Hola, Ana"
 * }
 * ```
 * @module
 */
import * as Ref from "modus.ts/Ref";
import { Panic, Result, TaggedError } from "modus.ts/Result";
import * as Num from "modus.ts/Num";
import * as Obj from "modus.ts/Obj";
import * as Str from "modus.ts/Str";
import * as NamedTuple from "@modus.ts/data-structures/NamedTuple";
import * as Locale from "./Locale.ts";

type Scalar = string | number | bigint;
/** The other form handles any category without an explicit translation. */
export type Plural = Readonly<Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }>;
/** A template or a set of plural forms selected by `count`. */
export type Message = string | Plural;
/** Each message maps locales to translations, as an object or a named tuple of locales. */
export type Definitions = Readonly<Record<string, object>>;
type LocaleKey<E> = Exclude<keyof E & string, keyof unknown[] | `${number}`>;
type Cell<E, L extends string> = L extends keyof E ? E[L] : never;

type Names<S> = S extends `${string}{${infer Name}}${infer Rest}` ? Name | Names<Rest> : never;
type Text<M> = M extends string ? M : M[keyof M];
type Params<M> = { [P in Names<Text<M>>]: Scalar } & ([M] extends [string] ? unknown : { count: number });
type Translation<M> = [M] extends [string]
  ? (keyof Params<M> extends never ? string : (values: Params<M>) => string)
  : (values: Params<M>) => string;

/** Every locale used by any message. */
export type LocalesOf<D extends Definitions> = { [K in keyof D]: LocaleKey<D[K]> }[keyof D];
/** One locale's messages: plain strings, or functions when the message has placeholders or plurals. */
export type Bound<D extends Definitions, L extends string> = {
  readonly [K in keyof D]: Translation<Cell<D[K], L>>;
};

/** The reactive current locale. Follows the Svelte store contract. */
export interface Store<T> {
  /** The active dictionary. The reference changes only when the locale does. */
  readonly current: T;
  /** The canonical tag last requested, such as "es-EC". */
  readonly locale: string;
  /** Switch locale and return the new dictionary. Unmatched or invalid tags use the default locale. */
  set(tag: string): T;
  /** Call the listener now and after every change. Returns the unsubscribe function. */
  subscribe(listener: (current: T) => void): () => void;
}

/** Look up a dictionary by language tag or subscribe to locale changes. */
export interface Accessors<D extends Definitions> {
  /** Resolve a runtime tag such as "es-EC". Unmatched or invalid tags use the default locale. */
  for(tag: string): Bound<D, LocalesOf<D>>;
  /** A reactive locale that starts at the given tag and resolves it like `for`. */
  store(tag?: string): Store<Bound<D, LocalesOf<D>>>;
}
/** The result of {@link make}: each locale as a property, plus `for` and `store`. */
export type Catalog<D extends Definitions> =
  Accessors<D> & { readonly [L in LocalesOf<D>]: Bound<D, L> };

const categories = /* @__PURE__ */ new Set(["zero", "one", "two", "few", "many", "other"]);
const placeholder = /\{([^{}]+)\}/g;

/** The placeholder names a message needs, or the reason it is malformed. */
function fieldsOf(message: Message): Set<string> | string {
  const fields = new Set<string>();
  const plural = typeof message !== "string";
  if (plural) {
    if (!message || typeof message !== "object" || !Obj.has(message, "other") ||
        Object.keys(message).some(name => !categories.has(name))) return "plural forms need 'other'";
    fields.add("count");
  }
  for (const text of plural ? Object.values(message) : [message]) {
    if (typeof text !== "string" || /[{}]/.test(text.replace(placeholder, ""))) return "malformed template";
    for (const match of text.matchAll(placeholder)) fields.add(match[1]);
  }
  return fields;
}

/**
 * The definitions are not a valid catalog. Check `kind`:
 * `InvalidLocale` for a tag that is not canonical, `UnknownFallback`, `MissingTranslation`,
 * `InvalidMessage` for a malformed template or plural, and `PlaceholderMismatch` between locales.
 * @category errors
 */
export class TranslationsError extends /* @__PURE__ */ TaggedError("Translations.TranslationsError")<{
  kind: "InvalidLocale" | "UnknownFallback" | "MissingTranslation" | "InvalidMessage" | "PlaceholderMismatch";
  message: string;
}> {}

/**
 * Build a catalog with one dictionary per locale. Plural rules follow the translation’s
 * language; number formatting follows the requested locale.
 * @param options - `fallback` defaults to the first declared locale.
 * @returns A catalog with `for(tag)` for lookup and `store(tag)` for subscriptions, or a
 *   `TranslationsError` for invalid locale tags, an unknown fallback, missing translations,
 *   malformed templates or inconsistent placeholders. The compiler already rejects most of
 *   these in literals, so the error mainly guards definitions loaded at runtime. Message
 *   functions are plain: calling one without the values the types require is a bug and raises a `Panic`.
 * @example
 * ```ts
 * const messages = Translations.make({
 *   items: { en: { one: "{count} item", other: "{count} items" } },
 * }).getOrThrow();
 * messages.for("en-GB").items({ count: 2 }); // "2 items"
 * ```
 * @category construction
 */
export function make<const D extends Definitions>(
  definitions: D & { readonly [K in keyof D]: Readonly<Record<LocalesOf<D>, Message>> },
  options: { fallback?: LocalesOf<D> } = {},
): Result<Catalog<D>, TranslationsError> {
  const invalid = (kind: TranslationsError["kind"], message: string) =>
    Result.error(new TranslationsError({ kind, message })) as Result<never, TranslationsError>;
  const keys = Object.keys(definitions);
  const table: Record<string, Record<string, Message>> = Object.fromEntries(keys.map(key => {
    const entry: object = definitions[key];
    return [key, Array.isArray(entry)
      ? NamedTuple.toRecord(entry as NamedTuple.NamedTuple<readonly string[], never>)
      : { ...entry }];
  }));
  const locales = [...new Set(keys.flatMap(key => Object.keys(table[key])))];
  const canonical = new Map<string, string>();
  for (const tag of locales) {
    if (Locale.parse(tag)?.toString() !== tag || tag === "for") {
      return invalid("InvalidLocale", "Locale must be a canonical language tag: " + tag);
    }
    canonical.set(tag, tag);
  }
  const fallback = options.fallback ?? locales[0];
  if (!canonical.has(fallback)) return invalid("UnknownFallback", "Unknown fallback locale: " + fallback);
  for (const key of keys) {
    const entry = table[key];
    let expected: Set<string> | undefined;
    for (const tag of locales) {
      if (!Obj.has(entry, tag)) return invalid("MissingTranslation", "Missing " + tag + " translation for " + key);
      const fields = fieldsOf(entry[tag]);
      if (typeof fields === "string") return invalid("InvalidMessage", "Invalid message " + key + " for " + tag + ": " + fields);
      expected ??= fields;
      if (fields.size !== expected.size || [...fields].some(name => !expected!.has(name))) {
        return invalid("PlaceholderMismatch", "Placeholders of " + key + " differ in " + tag);
      }
    }
  }

  function bind(catalog: string, formatLocale: string): Record<string, unknown> {
    const rules = new Intl.PluralRules(catalog);
    const numbers = new Intl.NumberFormat(formatLocale);
    return Object.freeze(Obj.fromEntries(keys.map(key => {
      const message: Message = table[key][catalog];
      const fields = fieldsOf(message) as Set<string>; // Validated above.
      if (typeof message === "string" && fields.size === 0) return [key, message];
      return [key, (values: Record<string, Scalar> = {}) => {
        let text = message;
        if (typeof text !== "string") {
          const count = Obj.get(values, "count");
          if (typeof count !== "number" || !Num.isFinite(count)) {
            throw new Panic("Expected a finite numeric count for " + key, new TypeError("Invalid count"));
          }
          text = text[rules.select(count)] ?? text.other;
        }
        return text.replace(placeholder, (_, name: string) => {
          const value = Obj.get(values, name);
          if (Str.isString(value)) return value;
          if (typeof value === "number" || typeof value === "bigint") return numbers.format(value);
          throw new Panic("Missing value for {" + name + "} in " + key, new TypeError("Missing value"));
        });
      }];
    })));
  }

  const result: Record<string, unknown> = Obj.fromEntries(locales.map(tag => [tag, bind(tag, tag)]));
  // One dictionary per requested tag keeps `current` referentially stable.
  const resolved = new Map<string, Record<string, unknown>>();
  function resolve(tag: string): { locale: string; bound: Record<string, unknown> } {
    const locale = Locale.parse(tag)?.toString() ?? fallback;
    let bound = resolved.get(locale);
    if (!bound) {
      bound = bind(Locale.match(locale, locales) ?? fallback, locale);
      resolved.set(locale, bound);
    }
    return { locale, bound };
  }
  result.for = (tag: string) => resolve(tag).bound;
  result.store = (tag: string = fallback) => {
    // One dictionary per requested tag, so identity comparison is enough.
    const state = Ref.make(resolve(tag), { equals: (a, b) => a.bound === b.bound });
    const dictionary = Ref.map(state, found => found.bound, { equals: Object.is });
    return {
      get current() { return state.get().bound; },
      get locale() { return state.get().locale; },
      set(next: string) {
        const found = resolve(next);
        state.set(found);
        return found.bound;
      },
      subscribe: dictionary.subscribe,
    };
  };
  return Result.ok(Object.freeze(result) as Catalog<D>) as Result<Catalog<D>, TranslationsError>;
}
