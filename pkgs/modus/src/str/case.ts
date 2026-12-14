/** Basic Unicode casing helpers.
 * @module
 */

/**
 * Lowercase the string, keeping the literal type when the input is a literal.
 *
 * @param v - The string to convert.
 * @returns The lowercase string. Locale-independent, unlike {@link toLocaleLowerCase}.
 * @example
 * ```ts
 * Str.toLowerCase("ÄB"); // "äb"
 * ```
 * @category casing
 */
export const toLowerCase = <T extends string>(v: T) => v.toLowerCase() as Lowercase<T>;

/**
 * Uppercase the string, keeping the literal type when the input is a literal.
 *
 * @param v - The string to convert.
 * @returns The uppercase string. Locale-independent, unlike {@link toLocaleUpperCase}.
 * @example
 * ```ts
 * Str.toUpperCase("straße"); // "STRASSE"
 * ```
 * @category casing
 */
export const toUpperCase = <T extends string>(v: T) => v.toUpperCase() as Uppercase<T>;

/**
 * Lowercase using locale-specific rules, such as the Turkish dotted/dotless i.
 *
 * @param v - The string to convert.
 * @param locales - BCP 47 locale(s). Defaults to the runtime locale.
 * @returns The lowercase string.
 * @example
 * ```ts
 * Str.toLocaleLowerCase("I", "tr"); // "ı"
 * ```
 * @category casing
 */
export const toLocaleLowerCase = (v: string, locales?: Intl.LocalesArgument) =>
  v.toLocaleLowerCase(locales);

/**
 * Uppercase using locale-specific rules.
 *
 * @param v - The string to convert.
 * @param locales - BCP 47 locale(s). Defaults to the runtime locale.
 * @returns The uppercase string.
 * @example
 * ```ts
 * Str.toLocaleUpperCase("i", "tr"); // "İ"
 * ```
 * @category casing
 */
export const toLocaleUpperCase = (v: string, locales?: Intl.LocalesArgument) =>
  v.toLocaleUpperCase(locales);

const upperFirst = (v: string) => v.replace(/^./su, c => c.toUpperCase());

/**
 * Uppercase the first Unicode code point, leaving the rest untouched. Works on surrogate pairs.
 *
 * @param v - The string to capitalize.
 * @returns The string with its first character uppercased.
 * @example
 * ```ts
 * Str.capitalize("élan vital"); // "Élan vital"
 * Str.capitalize("hELLO"); // "HELLO"
 * ```
 * @category casing
 */
export const capitalize = (v: string) => upperFirst(v);

/**
 * Lowercase the first Unicode code point, leaving the rest untouched.
 *
 * @param v - The string to change.
 * @returns The string with its first character lowercased.
 * @example
 * ```ts
 * Str.uncapitalize("HTTP"); // "hTTP"
 * ```
 * @category casing
 */
export const uncapitalize = (v: string) => v.replace(/^./su, c => c.toLowerCase());
