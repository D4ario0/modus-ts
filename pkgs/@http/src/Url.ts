/**
 * Parse URLs, join paths, compare origins and edit query parameters without mutation.
 * Path and query edits preserve string references as strings and return new objects for `URL` inputs.
 *
 * Parsing follows the WHATWG URL standard, the same rules the platform `URL` uses. Failures are
 * returned as a `Result` with a {@link ParseError}.
 *
 * @example
 * ```ts
 * import { Url } from "@modus.ts/http";
 *
 * const items = Url.parse("https://api.example.com/v1/items");
 * if (items.ok) Url.withQuery(items.value, { page: "2", tag: ["a", "b"] });
 * // https://api.example.com/v1/items?page=2&tag=a&tag=b
 * ```
 *
 * @module
 */
import { Result } from "modus.ts/Result";
import { UrlParseError as ParseError } from "./HttpError.ts";
export { ParseError };
import * as Schema from "modus.ts/Schema";
import * as Str from "modus.ts/Str";

/**
 * Resolve a reference against an optional base using native URL rules. An absolute reference
 * does not need a base, but a supplied base must still be valid.
 *
 * @param v - The URL string or relative reference.
 * @param base - The base URL that a relative reference resolves against.
 * @returns The parsed `URL` or a {@link ParseError} for an invalid URL or base, or a relative reference without a base.
 * @example
 * ```ts
 * Url.parse("/docs?x=1", "https://example.com/app/"); // Ok(https://example.com/docs?x=1)
 * Url.parse("not a url"); // Err(ParseError)
 * ```
 * @category parsing
 */
export const parse = (v: string, base?: string | URL): Result<URL, ParseError> =>
  Result.try(() => new URL(v, base), (cause) => new ParseError({ cause, message: "Invalid URL or base" }));

/**
 * Check whether two URLs share a scheme, host and port. URLs with an opaque origin (reported as `"null"`,
 * such as `data:` URLs) are never equal, even to themselves.
 *
 * @param a - The first URL.
 * @param b - The second URL.
 * @returns `true` when both have the same non-opaque origin.
 * @example
 * ```ts
 * Url.isSameOrigin(new URL("https://a.test/x"), new URL("https://a.test/y")); // true
 * Url.isSameOrigin(new URL("https://a.test/"), new URL("http://a.test/")); // false
 * ```
 * @category comparison
 */
export const isSameOrigin = (a: URL, b: URL): boolean =>
  a.origin !== "null" && a.origin === b.origin;

type Scalar = string | number | boolean;
/**
 * Arrays repeat a key, null and empty arrays remove it, and undefined skips it.
 * @category types
 */
export type Query = Readonly<Record<string, Scalar | readonly Scalar[] | null | undefined>>;

/**
 * Parse a query string with or without its leading question mark.
 * @category parsing
 */
export const parseQuery = (value: string): URLSearchParams => new URLSearchParams(value);

/**
 * Read the first occurrence, preserving empty strings.
 * @category inspection
 */
export const getParam = (params: URLSearchParams, name: string): string | undefined =>
  params.get(name) ?? undefined;

/**
 * Replace fields in a copy. Scalar replacements retain their original position.
 * @category updates
 */
export function setQuery(params: URLSearchParams, fields: Query): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    if (value === null || Array.isArray(value)) {
      next.delete(key);
      if (value) for (const item of value) next.append(key, String(item));
    } else {
      next.set(key, String(value));
    }
  }
  return next;
}

/**
 * Encode query fields without a leading question mark.
 * @category conversion
 */
export const stringifyQuery = (fields: Query): string =>
  setQuery(new URLSearchParams(), fields).toString();

/**
 * Group all values per key, including duplicates, in a prototype-free record.
 * @category conversion
 */
export function toRecord(params: URLSearchParams): Record<string, string[]> {
  const out: Record<string, string[]> = Object.create(null);
  for (const [key, value] of params) (out[key] ??= []).push(value);
  return out;
}

/**
 * Validate grouped values, including an array for each single-valued field.
 *
 * @returns The validated value, `SchemaError` for reported issues, `AsyncSchemaError`
 *   for a promise, or `ValidatorError` if validation throws.
 * @category validation
 */
export const decodeQuery = <S extends Schema.StandardSchemaV1>(schema: S, params: URLSearchParams) =>
  Schema.parse(schema, toRecord(params));

/**
 * Query-only helpers for native URLSearchParams.
 * @category query
 */
export const UrlParams = {
  parse: parseQuery,
  stringify: stringifyQuery,
  get: getParam,
  set: setQuery,
  toRecord,
  decode: decodeQuery,
} as const;

export declare namespace UrlParams {
  type Fields = Query;
}

// Split only the reference's query, leaving relative paths and fragments intact.
function parts(value: string) {
  const hash = Str.indexOf(value, "#") ?? value.length;
  const path = Str.slice(value, 0, hash);
  const start = Str.indexOf(path, "?") ?? path.length;
  return { path: Str.slice(path, 0, start), search: Str.slice(path, start), hash: Str.slice(value, hash) };
}

/**
 * Read the query of an absolute URL or relative reference as grouped values.
 * @category inspection
 */
export function getQuery(value: URL | string): Record<string, string[]> {
  return toRecord(typeof value === "string" ? parseQuery(parts(value).search) : value.searchParams);
}

function edit(value: string | URL, update: (params: URLSearchParams) => URLSearchParams) {
  const { path, search, hash } = parts(String(value));
  const params = update(parseQuery(search));
  const next = path + (params.size ? "?" + params : "") + hash;
  return typeof value === "string" ? next : new URL(next);
}

/**
 * Merge fields into an absolute URL or relative reference, preserving the fragment.
 * @category updates
 */
export function withQuery(value: URL, fields: Query): URL;
export function withQuery(value: string, fields: Query): string;
export function withQuery(value: string | URL, fields: Query): string | URL;
export function withQuery(value: string | URL, fields: Query) {
  return edit(value, params => setQuery(params, fields));
}

/**
 * Remove every occurrence of the given keys, or the whole query if omitted.
 * @category updates
 */
export function withoutQuery(value: URL, keys?: readonly string[]): URL;
export function withoutQuery(value: string, keys?: readonly string[]): string;
export function withoutQuery(value: string | URL, keys?: readonly string[]): string | URL;
export function withoutQuery(value: string | URL, keys?: readonly string[]) {
  return edit(value, params => {
    if (!keys) return new URLSearchParams();
    for (const key of keys) params.delete(key);
    return params;
  });
}

/**
 * Append path fragments before the base query and hash. Only slashes at the
 * join boundaries are collapsed. Escape query and hash delimiters in paths.
 * @example
 * ```ts
 * Url.join("/api/?lang=en", "/users", "42"); // "/api/users/42?lang=en"
 * ```
 * @category updates
 */
export function join(base: URL, ...paths: string[]): URL;
export function join(base: string, ...paths: string[]): string;
export function join(base: URL | string, ...paths: string[]): URL | string;
export function join(base: URL | string, ...paths: string[]) {
  const { path, search, hash } = parts(String(base));
  const authority = /^(?:[a-z][a-z0-9+.-]*:)?\/\/[^/]*/i.exec(path)?.[0] ?? "";
  let joined = Str.slice(path, authority.length);
  for (const part of paths) {
    if (!part) continue;
    let end = joined.length;
    while (end && joined[end - 1] === "/") end--;
    const suffix = Str.replace(part, /^\/+/, "");
    const slash = joined || authority || Str.startsWith(part, "/") ? "/" : "";
    const escaped = Str.replaceAll(Str.replaceAll(suffix, "?", "%3F"), "#", "%23");
    joined = Str.slice(joined, 0, end) + slash + escaped;
  }
  const next = authority + joined + search + hash;
  return typeof base === "string" ? next : new URL(next);
}
