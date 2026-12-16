/**
 * Read request cookies, build `Cookie` and `Set-Cookie` headers and adapt a
 * framework's cookie API to a request-scoped jar.
 * Append each response cookie separately with `headers.append("Set-Cookie", value)`.
 *
 * @example
 * ```ts
 * import { Cookies } from "@modus.ts/http";
 *
 * Cookies.parse("theme=dark; lang=en").theme; // "dark"
 * Cookies.serialize("theme", "dark", { path: "/", secure: true });
 * // Ok("theme=dark; Path=/; Secure")
 * ```
 * @module
 */
import * as Str from "modus.ts/Str";
import { Result } from "modus.ts/Result";
import { CookiesErrorReason, CookiesError } from "./HttpError.ts";
export { CookiesErrorReason, CookiesError };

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
 * Cookie attributes passed to the framework when writing a cookie.
 * @category configuration
 */
export interface CookieSetOptions {
  readonly path: string;
  /** Seconds until expiry. */
  readonly maxAge: number;
  readonly httpOnly: boolean;
  readonly secure: boolean;
  readonly sameSite: "lax" | "strict" | "none";
}

/**
 * The cookies of one framework request. Reads access incoming cookies and
 * writes update the outgoing response. Pass a compatible framework object
 * directly or bind these operations to the current request.
 *
 * @category types
 */
export interface CookieJar {
  get(name: string): string | undefined;
  set(name: string, value: string, options: CookieSetOptions): void;
  delete(name: string, options: { readonly path: string }): void;
}

/**
 * Adapt a framework's cookie operations for one request.
 * @category construction
 */
export const CookieJar = {
  /**
   * Keep the original receiver when delegating to framework methods.
   * @category construction
   */
  make(adapter: CookieJar): CookieJar {
    return {
      get: (name) => adapter.get(name),
      set: (name, value, options) => adapter.set(name, value, options),
      delete: (name, options) => adapter.delete(name, options),
    };
  },
} as const;

/**
 * Check whether an unknown value is an instance of {@link CookiesError}.
 *
 * @example
 * ```ts
 * const error = Cookies.CookiesError.fromReason("InvalidCookieName");
 * Cookies.isCookiesError(error); // true
 * ```
 * @category inspection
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
  for (const pair of Str.split(header, ";")) {
    const index = Str.indexOf(pair, "=");
    if (index === undefined || index === 0) continue;
    const name = Str.trim(Str.slice(pair, 0, index));
    if (!validName.test(name) || Object.hasOwn(cookies, name)) continue;
    let value = Str.trim(Str.slice(pair, index + 1));
    if (Str.startsWith(value, '"') && Str.endsWith(value, '"')) value = Str.slice(value, 1, -1);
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
  return Result.try(write, (cause) =>
    isCookiesError(cause) ? cause : CookiesError.fromReason("InvalidCookieValue", cause));
}

/**
 * Build a single `Cookie` header for an outgoing request. Pass raw values so each
 * value is percent-encoded exactly once.
 *
 * @param cookies - One value per cookie name.
 * @returns `Ok` with the header value (an empty string for an empty record), or `Err` with a {@link CookiesError} for an invalid name or unencodable value.
 * @example
 * ```ts
 * Cookies.stringify({ city: "New York", theme: "dark" });
 * // Ok("city=New%20York; theme=dark")
 * ```
 * @category serialization
 */
export const stringify = (
  cookies: Readonly<Record<string, string>>,
): Result<string, CookiesError> =>
  encode(() =>
    Object.entries(cookies)
      .map(([name, value]) => pair(name, value))
      .join("; "),
  );

/**
 * Build one response `Set-Cookie` value. Append each cookie separately to keep
 * previous cookies on the response.
 *
 * @param name - A nonempty HTTP token.
 * @param value - The raw value to percent-encode.
 * @param options - Optional lifetime, scope and browser attributes.
 * @returns The header value or a {@link CookiesError} for an invalid name, value or attribute.
 * @example
 * ```ts
 * const headers = new Headers();
 * const cookie = Cookies.serialize("theme", "dark", { path: "/", maxAge: 3600 });
 * if (cookie.ok) headers.append("Set-Cookie", cookie.value);
 * // theme=dark; Max-Age=3600; Path=/
 * ```
 * @category serialization
 */
export const serialize = (
  name: string,
  value: string,
  options: Options = {},
): Result<string, CookiesError> =>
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
      const labels = Str.split(Str.replace(domain, /^\./, ""), ".");
      if (labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) {
        throw CookiesError.fromReason("InvalidCookieDomain");
      }
      parts.push("Domain=" + domain);
    }
    if (path !== undefined) {
      if (!/^\/[\x20-\x3a\x3c-\x7e]*$/.test(path))
        throw CookiesError.fromReason("InvalidCookiePath");
      parts.push("Path=" + path);
    }
    if (expires !== undefined) {
      if (!Number.isFinite(expires.getTime()))
        throw CookiesError.fromReason("InvalidCookieExpires");
      parts.push("Expires=" + expires.toUTCString());
    }
    if (httpOnly) parts.push("HttpOnly");
    if (secure) parts.push("Secure");
    if (sameSite !== undefined) {
      if (!["strict", "lax", "none"].includes(sameSite))
        throw CookiesError.fromReason("InvalidCookieSameSite");
      parts.push("SameSite=" + Str.capitalize(sameSite));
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
 * @returns The expiration header or a {@link CookiesError} for an invalid name or attribute.
 * @example
 * ```ts
 * Cookies.remove("theme", { path: "/" });
 * // Ok("theme=; Max-Age=0; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT")
 * ```
 * @category serialization
 */
export const remove = (name: string, options: Omit<Options, "maxAge" | "expires"> = {}) =>
  serialize(name, "", { ...options, maxAge: 0, expires: new Date(0) });
