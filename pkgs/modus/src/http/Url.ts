/**
 * Native URL parsing and immutable edits. Every edit returns a new `URL`; the input is never mutated.
 *
 * Parsing follows the WHATWG URL standard, the same rules the platform `URL` uses. Failures are
 * returned as a `Result` with a {@link ParseError}.
 *
 * @example
 * ```ts
 * import { Url } from "modus-ts";
 *
 * const items = Url.parse("https://api.example.com/v1/items");
 * if (items.isOk()) Url.withQuery(items.value, { page: "2", tag: ["a", "b"] });
 * // https://api.example.com/v1/items?page=2&tag=a&tag=b
 * ```
 *
 * @module
 */
import { Result, TaggedError } from "../internal/result.ts";
import * as UrlParams from "./UrlParams.ts";

/**
 * The reference is not a valid URL, or it is relative and no valid base was given.
 *
 * @category errors
 */
export class ParseError extends TaggedError("Url.ParseError")<{
  /** The underlying exception. */
  cause: unknown;
  message: string;
}> {}

/**
 * Resolve a reference against an optional base using native URL rules. An absolute reference
 * ignores the base.
 *
 * @param v - The URL string or relative reference.
 * @param base - The base URL that a relative reference resolves against.
 * @returns `Ok` with the parsed `URL`, or `Err` with a {@link ParseError}.
 * @example
 * ```ts
 * Url.parse("/docs?x=1", "https://example.com/app/"); // Ok(https://example.com/docs?x=1)
 * Url.parse("not a url"); // Err(ParseError)
 * ```
 * @category parsing
 */
export const parse = (v: string, base?: string | URL): Result<URL, ParseError> =>
  Result.try({
    try: () => new URL(v, base),
    catch: (cause) => new ParseError({ cause, message: "Invalid URL or base" }),
  });

/**
 * Merge query fields into a copy of the URL. Existing keys are replaced, other entries keep their
 * order, and the fragment is preserved.
 *
 * @param v - The URL to start from.
 * @param fields - Keys to set. A string sets one value; an array sets repeated keys; an empty array removes the key.
 * @returns A new `URL` with the updated query.
 * @example
 * ```ts
 * Url.withQuery(new URL("https://x.test/a?q=1#top"), { q: "2", lang: "en" });
 * // https://x.test/a?q=2&lang=en#top
 * ```
 * @category edits
 */
export const withQuery = (v: URL, fields: UrlParams.Fields): URL => {
  const out = new URL(v);
  out.search = UrlParams.set(v.searchParams, fields).toString();
  return out;
};

/**
 * Remove named query parameters from a copy of the URL, or the whole query when no keys are given.
 * Every occurrence of a named key is removed.
 *
 * @param v - The URL to start from.
 * @param keys - Keys to remove. Omit to drop the entire query string.
 * @returns A new `URL` without the removed parameters.
 * @example
 * ```ts
 * Url.withoutQuery(new URL("https://x.test/?a=1&b=2&a=3"), ["a"]); // https://x.test/?b=2
 * Url.withoutQuery(new URL("https://x.test/?a=1")); // https://x.test/
 * ```
 * @category edits
 */
export const withoutQuery = (v: URL, keys?: readonly string[]): URL => {
  const out = new URL(v);
  if (keys === undefined) out.search = "";
  else for (const key of keys) out.searchParams.delete(key);
  return out;
};

/**
 * Whether two URLs share a scheme, host and port. URLs with an opaque origin (reported as `"null"`,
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
