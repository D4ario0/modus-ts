/**
 * Send HTTP requests and handle URLs, headers, forms and bodies with web platform types.
 *
 * - {@link HttpClient} fetches individual URLs or creates named endpoints with shared defaults.
 * - {@link MediaType} parses `Content-Type` headers and recognizes JSON and XML.
 * - {@link HttpBody} reads or streams a request or response body once.
 * - {@link FormData} edits and validates repeated form fields and uploads without mutation.
 * - {@link Url} resolves references, joins paths and edits query parameters.
 * - {@link Cookies} reads request cookies and writes validated `Set-Cookie` headers through a `CookieJar`.
 * - {@link HttpStatus} provides status constants and maps responses to tagged errors.
 * - {@link isHttpError} identifies HTTP-specific failures.
 *
 * @example
 * ```ts
 * import { HttpClient, Url } from "@modus.ts/http";
 *
 * const url = Url.withQuery(new URL("https://api.example.com/search"), { q: "tea" });
 * const res = await HttpClient.fetch(url, { timeoutMs: 5000 });
 * if (res.ok) console.log(res.value);
 * else console.error(res.error._tag);
 * ```
 * @module
 */
export * as Url from "./Url.ts";
export * as HttpClient from "./HttpClient.ts";
export * as HttpBody from "./HttpBody.ts";
export * as FormData from "./FormData.ts";
export * as HttpStatus from "./HttpStatus.ts";
export * as Cookies from "./Cookies.ts";
export * from "./HttpError.ts";
export * as MediaType from "./MediaType.ts";
