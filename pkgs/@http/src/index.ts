/**
 * HTTP utilities built on the web platform (`Request`, `Response`, `Headers`, `URL`, `fetch`).
 *
 * Operations that can fail for expected reasons return a `Result` with a tagged error. Import
 * the namespaces from the package root, or from this module:
 *
 * - {@link HttpClient}: `fetch` (body read chosen by `as`, default JSON) and named endpoints via `create`, with typed failures.
 * - {@link MediaType}: MIME constants and Content-Type parsing.
 * - {@link HttpBody}: one-shot readers for request and response bodies.
 * - {@link FormData}: immutable form fields, uploads and schema validation.
 * - {@link Url}: parsing, immutable URL edits and query operations via `Url.UrlParams`.
 * - {@link Cookies}: cookie headers and request-scoped adapters via `Cookies.CookieJar.make`.
 * - {@link HttpStatus}: status-code classes.
 *
 * @example
 * ```ts
 * import { HttpClient, Url } from "@modus.ts/http";
 *
 * const url = Url.withQuery(new URL("https://api.example.com/search"), { q: "tea" });
 * const res = await HttpClient.fetch(url, { timeoutMs: 5000 });
 * ```
 *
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
