/**
 * Read request `Cookie` headers and build `Cookie` and `Set-Cookie` values.
 * Append each response cookie separately with `headers.append("Set-Cookie", value)`.
 *
 * @example
 * ```ts
 * import { Cookies } from "modus-ts";
 *
 * Cookies.parse("theme=dark; lang=en").theme; // "dark"
 * Cookies.serialize("theme", "dark", { path: "/", secure: true });
 * // Ok("theme=dark; Path=/; Secure")
 * ```
 * @module
 */
import { Result, TaggedError } from "../internal/result.ts";

/**
 * Attributes shared by {@link serialize} and {@link remove}. Only supplied attributes
 * appear in the header. The serializer validates individual fields and leaves browser
 * acceptance rules to the caller.
 *
 * @category types
 */
export interface Options {
  /** Lifetime in seconds. Must be a safe integer. Zero expires the cookie immediately. */
  maxAge?: number;
  /** Host scope, such as `"example.org"`. Omit for a host-only cookie. */
  domain?: string;
  /** Request path prefix. Use `"/"` for the whole site. Semicolons are invalid. */
  path?: string;
  /** Absolute expiration time, written in UTC. Use a valid `Date`. */
  expires?: Date;
  /** Include `HttpOnly` to keep the cookie out of client-side JavaScript. */
  httpOnly?: boolean;
  /** Include `Secure` for HTTPS requests. */
  secure?: boolean;
  /** Cross-site policy. Pair `"none"` with `secure: true`. */
  sameSite?: "strict" | "lax" | "none";
  /** Request partitioned storage. Pair with `secure: true`. */
  partitioned?: boolean;
}

/**
 * The validation failure carried by {@link CookiesError}. A malformed Unicode value
 * preserves the original `URIError` in `cause`.
 *
 * - `InvalidCookieName` or `InvalidCookieValue` identifies a bad name or encoding failure.
 * - `InvalidCookieDomain`, `InvalidCookiePath`, `InvalidCookieExpires` and `InvalidCookieSameSite` identify invalid attributes.
 * - `CookieInfinityMaxAge` covers either infinity. Other values that fail the safe integer check produce `InvalidCookieMaxAge`.
 *
 * @category errors
 */
export class CookiesErrorReason extends Error {
  readonly _tag:
    | "InvalidCookieName"
    | "InvalidCookieValue"
    | "InvalidCookieDomain"
    | "InvalidCookiePath"
    | "CookieInfinityMaxAge"
    | "InvalidCookieMaxAge"
    | "InvalidCookieExpires"
    | "InvalidCookieSameSite";

  constructor(options: { _tag: CookiesErrorReason["_tag"]; cause?: unknown }) {
    super(options._tag, { cause: options.cause });
    this._tag = options._tag;
  }
}

/**
 * Returned by {@link stringify}, {@link serialize} and {@link remove} when a header
 * cannot be written. Use `reason._tag` to distinguish failures.
 *
 * @example
 * ```ts
 * const result = Cookies.serialize("theme", "dark", { path: "account" });
 * if (result.isErr()) {
 *   result.error._tag;        // "CookiesError"
 *   result.error.reason._tag; // "InvalidCookiePath"
 * }
 * ```
 * @category errors
 */
export class CookiesError extends TaggedError("CookiesError")<{
  readonly reason: CookiesErrorReason;
  message: string;
}> {
  /** Create a validation error with an optional underlying cause. */
  static fromReason(tag: CookiesErrorReason["_tag"], cause?: unknown): CookiesError {
    return new CookiesError({ reason: new CookiesErrorReason({ _tag: tag, cause }), message: tag });
  }
}

/**
 * Check whether an unknown value is an instance of {@link CookiesError}.
 *
 * @example
 * ```ts
 * const error = Cookies.CookiesError.fromReason("InvalidCookieName");
 * Cookies.isCookiesError(error); // true
 * ```
 * @category guards
 */
export const isCookiesError = (value: unknown): value is CookiesError =>
  value instanceof CookiesError;

const validName = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

/**
 * Read all cookies from a request. The first valid pair for each name wins.
 * Pairs without `=` or with invalid names are skipped. Values are percent-decoded
 * once. A literal `+` stays intact and malformed escapes leave the value unchanged.
 *
 * @param header - The request's `Cookie` header, as returned by `request.headers.get("cookie")`.
 * @returns A prototype-free record. A missing header produces an empty record.
 * @example
 * ```ts
 * Cookies.parse("city=New%20York; theme=dark; theme=light");
 * // { city: "New York", theme: "dark" }
 * ```
 * @category parsing
 */
export function parse(header: string | null | undefined): Record<string, string> {
  const cookies: Record<string, string> = Object.create(null);
  if (!header) return cookies;
  for (const pair of header.split(";")) {
    const index = pair.indexOf("=");
    if (index < 1) continue;
    const name = pair.slice(0, index).trim();
    if (!validName.test(name) || Object.hasOwn(cookies, name)) continue;
    let value = pair.slice(index + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    try {
      cookies[name] = decodeURIComponent(value);
    } catch {
      cookies[name] = value;
    }
  }
  return cookies;
}

/**
 * Read one cookie by its case-sensitive name. For several lookups, call {@link parse} once.
 *
 * @param header - The request's `Cookie` header.
 * @param name - The cookie name.
 * @returns The first decoded value, including an empty string, or `undefined` if absent.
 * @example
 * ```ts
 * Cookies.get("theme=", "theme"); // ""
 * Cookies.get(null, "theme");     // undefined
 * ```
 * @category parsing
 */
export const get = (header: string | null | undefined, name: string): string | undefined =>
  parse(header)[name];

function pair(name: string, value: string): string {
  if (!validName.test(name)) throw CookiesError.fromReason("InvalidCookieName");
  return name + "=" + encodeURIComponent(value);
}

function encode(write: () => string): Result<string, CookiesError> {
  return Result.try({
    try: write,
    catch: (cause) => isCookiesError(cause) ? cause : CookiesError.fromReason("InvalidCookieValue", cause),
  });
}

/**
 * Build a single `Cookie` header for an outgoing request. Pass raw values so each
 * value is percent-encoded exactly once.
 *
 * @param cookies - One value per cookie name.
 * @returns `Ok` with the header value (an empty string for an empty record), or `Err` with a {@link CookiesError}.
 * @example
 * ```ts
 * Cookies.stringify({ city: "New York", theme: "dark" });
 * // Ok("city=New%20York; theme=dark")
 * ```
 * @category serialization
 */
export const stringify = (cookies: Readonly<Record<string, string>>): Result<string, CookiesError> =>
  encode(() => Object.entries(cookies).map(([name, value]) => pair(name, value)).join("; "));

/**
 * Build one response `Set-Cookie` value. Append each cookie separately to keep
 * previous cookies on the response.
 *
 * @param name - A nonempty HTTP token.
 * @param value - The raw value to percent-encode.
 * @param options - Optional lifetime, scope and browser attributes.
 * @returns `Ok` with the header value, or `Err` with a {@link CookiesError}.
 * @example
 * ```ts
 * const headers = new Headers();
 * const cookie = Cookies.serialize("theme", "dark", { path: "/", maxAge: 3600 });
 * if (cookie.isOk()) headers.append("Set-Cookie", cookie.value);
 * // theme=dark; Max-Age=3600; Path=/
 * ```
 * @category serialization
 */
export const serialize = (name: string, value: string, options: Options = {}): Result<string, CookiesError> =>
  encode(() => {
    const parts = [pair(name, value)];
    const { maxAge, domain, path, expires, httpOnly, secure, sameSite, partitioned } = options;
    if (maxAge !== undefined) {
      if (maxAge === Infinity || maxAge === -Infinity) {
        throw CookiesError.fromReason("CookieInfinityMaxAge");
      }
      if (!Number.isSafeInteger(maxAge)) throw CookiesError.fromReason("InvalidCookieMaxAge");
      parts.push("Max-Age=" + maxAge);
    }
    if (domain !== undefined) {
      const labels = domain.replace(/^\./, "").split(".");
      if (labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) {
        throw CookiesError.fromReason("InvalidCookieDomain");
      }
      parts.push("Domain=" + domain);
    }
    if (path !== undefined) {
      if (!/^\/[\x20-\x3a\x3c-\x7e]*$/.test(path)) throw CookiesError.fromReason("InvalidCookiePath");
      parts.push("Path=" + path);
    }
    if (expires !== undefined) {
      if (!Number.isFinite(expires.getTime())) throw CookiesError.fromReason("InvalidCookieExpires");
      parts.push("Expires=" + expires.toUTCString());
    }
    if (httpOnly) parts.push("HttpOnly");
    if (secure) parts.push("Secure");
    if (sameSite !== undefined) {
      if (!["strict", "lax", "none"].includes(sameSite)) throw CookiesError.fromReason("InvalidCookieSameSite");
      parts.push("SameSite=" + sameSite.charAt(0).toUpperCase() + sameSite.slice(1));
    }
    if (partitioned) parts.push("Partitioned");
    return parts.join("; ");
  });

/**
 * Build a `Set-Cookie` value with an empty value, zero lifetime and an expiration
 * date at the Unix epoch. Append it to the response to ask the browser to delete the cookie.
 *
 * @param name - The name used when setting the cookie.
 * @param options - Match the original path and domain. Omit the domain for a host-only cookie.
 * @returns `Ok` with the expiration header value, or `Err` with a {@link CookiesError}.
 * @example
 * ```ts
 * Cookies.remove("theme", { path: "/" });
 * // Ok("theme=; Max-Age=0; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT")
 * ```
 * @category serialization
 */
export const remove = (name: string, options: Omit<Options, "maxAge" | "expires"> = {}) =>
  serialize(name, "", { ...options, maxAge: 0, expires: new Date(0) });
