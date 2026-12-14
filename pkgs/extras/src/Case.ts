/**
 * Case conversion and word splitting. Identifiers such as `HTTPServer`, `myKey`, `api-v2`
 * and free text such as `Año Nuevo` are split into words, then joined in the requested style.
 *
 * Word boundaries fall before capitals (`myKey` → `my`, `Key`), before the last capital of an
 * acronym (`HTTPServer` → `HTTP`, `Server`), and between letters and digits in the numeric
 * variants. Non-letter, non-digit characters separate words by default.
 *
 * Use {@link slugify} for ASCII URL slugs, and {@link noCase} for custom splitting and joining.
 *
 * @example
 * ```ts
 * import * as Case from "@modus.ts/extras/Case";
 *
 * Case.camelCase("user_id"); // "userId"
 * Case.pascalCase("http-server"); // "HttpServer"
 * Case.snakeCase("HTTPServer"); // "http_server"
 * ```
 *
 * @module
 */
import { isPanic, Panic, Str } from "modus.ts";

type Patterns = RegExp | readonly RegExp[];

/**
 * Options for {@link noCase} and the helpers built on it.
 *
 * @category options
 */
export interface NoCaseOptions {
  /** Text placed between words. Defaults to a single space. */
  readonly delimiter?: string;
  /**
   * Patterns that mark a boundary between words. Each match inserts a boundary between
   * capture groups 1 and 2, so the pattern should have exactly two groups.
   */
  readonly splitRegExp?: Patterns;
  /** Matches are removed and act as word boundaries. Defaults to anything that is not a letter, mark or digit. */
  readonly stripRegExp?: Patterns;
  /** Applied to each word, with its index and all words. Defaults to lowercasing. */
  readonly transform?: (part: string, index: number, parts: readonly string[]) => string;
}

// Split before capitals in "myKey" and before the final capital in "HTTPServer".
const boundaries = [
  /([\p{Ll}\p{N}]\p{M}*)(\p{Lu})/gu,
  /(\p{Lu})(\p{Lu}\p{Ll})/gu,
];
const numericBoundaries = [...boundaries, /(\p{L}\p{M}*)(\p{N})/gu, /(\p{N})(\p{L})/gu];

const substitute = (v: string, patterns: Patterns, replacement: string) => {
  if (patterns instanceof RegExp) return v.replace(patterns, replacement);
  for (const pattern of patterns) v = v.replace(pattern, replacement);
  return v;
};

const segment = (v: string, split: Patterns, strip: Patterns = /[^\p{L}\p{M}\p{N}]+/gu) => {
  const separated = substitute(v, split, "$1\0$2");
  return substitute(separated, strip, "\0")
    .split("\0").filter(Boolean);
};

/**
 * Split text into words without changing their spelling or case. Acronyms, camel case and
 * numeric runs are split at their natural boundaries.
 *
 * @param v - An identifier or free text.
 * @returns The words, in order. Empty for input with no letters, marks or digits.
 * @example
 * ```ts
 * Case.words("XMLHttpRequest2"); // ["XML", "Http", "Request", "2"]
 * Case.words("  ¿qué pasa?  "); // ["qué", "pasa"]
 * ```
 * @category splitting
 */
export const words = (v: string): string[] => segment(v, numericBoundaries);

/**
 * General-purpose word joiner. The other case helpers are built on it. By default the result is
 * lowercase words joined by spaces.
 *
 * @param v - The text to convert.
 * @param options - Delimiter, split and strip patterns, and a per-word transform.
 * @returns The joined words.
 * @example
 * ```ts
 * Case.noCase("myHTTPServer"); // "my http server"
 * Case.noCase("a.b/c", { delimiter: "+" }); // "a+b+c"
 * ```
 * @category splitting
 */
export const noCase = (v: string, options: NoCaseOptions = {}): string => {
  const tokens = segment(v, options.splitRegExp ?? boundaries, options.stripRegExp);
  const transform = options.transform;
  const delimiter = options.delimiter ?? " ";
  if (!transform) return tokens.map(word => word.toLowerCase()).join(delimiter);
  try {
    return tokens.map(transform).join(delimiter);
  } catch (cause) {
    if (isPanic(cause)) throw cause;
    throw new Panic({ message: "Case.noCase transform threw", cause });
  }
};

const title = (word: string) => Str.capitalize(word.toLowerCase());

/**
 * Capitalize each word, joined by spaces. Uses the same word boundaries as {@link pascalCase}.
 *
 * @param v - The text to convert.
 * @returns The title-cased text.
 * @example
 * ```ts
 * Case.titleCase("the HTTP server"); // "The Http Server"
 * ```
 * @category casing
 */
export const titleCase = (v: string) => noCase(v, { transform: title });

/**
 * Convert to camel case: the first word is lowercase, and each later word is capitalized.
 *
 * @param v - The text to convert.
 * @returns The camel-cased identifier.
 * @example
 * ```ts
 * Case.camelCase("user_id"); // "userId"
 * Case.camelCase("HTTPServer"); // "httpServer"
 * ```
 * @category casing
 */
export const camelCase = (v: string) => noCase(v, {
  delimiter: "",
  transform: (word, i) => i === 0 ? word.toLowerCase() : title(word),
});

/**
 * Convert to Pascal case: every word is capitalized and no delimiter is used.
 *
 * @param v - The text to convert.
 * @returns The Pascal-cased identifier.
 * @example
 * ```ts
 * Case.pascalCase("http-server"); // "HttpServer"
 * ```
 * @category casing
 */
export const pascalCase = (v: string) => noCase(v, { delimiter: "", transform: title });

/**
 * Convert to snake case: lowercase words joined by underscores.
 *
 * @param v - The text to convert.
 * @returns The snake-cased identifier.
 * @example
 * ```ts
 * Case.snakeCase("HTTPServer"); // "http_server"
 * Case.snakeCase("Año Nuevo"); // "año_nuevo"
 * ```
 * @category casing
 */
export const snakeCase = (v: string) => noCase(v, { delimiter: "_" });

/**
 * Convert to kebab case: lowercase Unicode words joined by hyphens. Use {@link slugify} for ASCII output.
 *
 * @param v - Identifier or free text.
 * @returns The converted string, empty when no words remain.
 * @example
 * ```ts
 * Case.kebabCase("Año Nuevo"); // "año-nuevo"
 * ```
 * @category casing
 */
export const kebabCase = (v: string) => noCase(v, { delimiter: "-" });

/**
 * Alias for {@link kebabCase}.
 *
 * @example
 * ```ts
 * Case.toKebabCase("fooBarBaz"); // "foo-bar-baz"
 * ```
 * @category casing
 */
export const toKebabCase = kebabCase;

/**
 * Convert to config case: uppercase words joined by underscores, keeping version groups together.
 *
 * @param v - The text to convert.
 * @returns The config-cased identifier.
 * @example
 * ```ts
 * Case.configCase("api-v2 xml"); // "API_V2_XML"
 * ```
 * @category casing
 */
export const configCase = (v: string) =>
  noCase(v, { delimiter: "_", transform: word => word.toUpperCase() });

/**
 * Convert to constant case: uppercase words joined by underscores, with letters and digits split apart.
 *
 * @param v - The text to convert.
 * @returns The constant-cased identifier.
 * @example
 * ```ts
 * Case.constantCase("api-v2"); // "API_V_2"
 * ```
 * @category casing
 */
export const constantCase = (v: string) => noCase(v, {
  delimiter: "_",
  splitRegExp: numericBoundaries,
  transform: word => word.toUpperCase(),
});

/**
 * Alias for {@link snakeCase}. Converts camel case to snake case.
 *
 * @example
 * ```ts
 * Case.camelToSnake("fooBarBaz"); // "foo_bar_baz"
 * ```
 * @category casing
 */
export const camelToSnake = snakeCase;

/**
 * Alias for {@link snakeCase}. Converts Pascal case to snake case.
 *
 * @example
 * ```ts
 * Case.pascalToSnake("FooBar"); // "foo_bar"
 * ```
 * @category casing
 */
export const pascalToSnake = snakeCase;

/**
 * Alias for {@link camelCase}. Converts snake case to camel case.
 *
 * @example
 * ```ts
 * Case.snakeToCamel("foo_bar_baz"); // "fooBarBaz"
 * ```
 * @category casing
 */
export const snakeToCamel = camelCase;

/**
 * Alias for {@link pascalCase}. Converts snake case to Pascal case.
 *
 * @example
 * ```ts
 * Case.snakeToPascal("foo_bar"); // "FooBar"
 * ```
 * @category casing
 */
export const snakeToPascal = pascalCase;

/**
 * Replace every underscore with a hyphen. A plain substitution: no word splitting or case change.
 *
 * @param v - The text to convert.
 * @returns The text with `_` replaced by `-`.
 * @example
 * ```ts
 * Case.snakeToKebab("user_profile_id"); // "user-profile-id"
 * ```
 * @category casing
 */
export const snakeToKebab = (v: string) => v.replaceAll("_", "-");

/**
 * Replace every hyphen with an underscore. A plain substitution: no word splitting or case change.
 *
 * @param v - The text to convert.
 * @returns The text with `-` replaced by `_`.
 * @example
 * ```ts
 * Case.kebabToSnake("user-profile-id"); // "user_profile_id"
 * ```
 * @category casing
 */
export const kebabToSnake = (v: string) => v.replaceAll("-", "_");

/**
 * Whether the string is a URL-safe slug: lowercase ASCII letters and digits, with single
 * internal hyphens or underscores between runs.
 *
 * @param v - The string to test.
 * @returns `true` for a valid slug. Empty strings and leading, trailing or doubled separators are rejected.
 * @example
 * ```ts
 * Case.isSlug("my-first_post2"); // true
 * Case.isSlug("Not--a-slug"); // false
 * ```
 * @category casing
 */
export const isSlug = (v: string): boolean => /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/u.test(v);

/**
 * Convert to an ASCII URL slug. Compatibility forms and accents are folded (`é` → `e`), then all
 * non-alphanumeric runs become single hyphens and the result is lowercased.
 *
 * @param v - The text to convert.
 * @returns The slug, or `""` if no ASCII letters or digits remain.
 * @example
 * ```ts
 * Case.slugify("Crème brûlée!"); // "creme-brulee"
 * Case.slugify("日本語"); // ""
 * ```
 * @category casing
 */
export const slugify = (v: string): string => {
  const ascii = v.normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^A-Za-z0-9]+/g, " ");
  return words(ascii).join("-").toLowerCase();
};
