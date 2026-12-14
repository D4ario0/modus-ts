/**
 * HTTP utilities built on the web platform (`Request`, `Response`, `Headers`, `URL`, `fetch`).
 *
 * Operations that can fail for expected reasons return a `Result` with a tagged error. Import
 * the namespaces from the package root, or from this module:
 *
 * - {@link HttpClient}: `fetch` (body read chosen by `as`, default JSON) and named endpoints via `create`, with typed failures.
 * - {@link HttpBody}: one-shot readers for request and response bodies.
 * - {@link Url}: parsing and immutable URL edits.
 * - {@link UrlParams}: immutable query-string operations.
 * - {@link Cookies}: request Cookie and response Set-Cookie headers.
 * - {@link HttpStatus}: status-code classes.
 *
 * @example
 * ```ts
 * import { HttpClient, Url } from "modus.ts";
 *
 * const url = Url.withQuery(new URL("https://api.example.com/search"), { q: "tea" });
 * const res = await HttpClient.fetch(url, { timeoutMs: 5000 });
 * ```
 *
 * @module
 */
export * as Url from "./Url.ts";
export * as UrlParams from "./UrlParams.ts";
export * as HttpClient from "./HttpClient.ts";
export * as HttpBody from "./HttpBody.ts";
export * as HttpStatus from "./HttpStatus.ts";
export * as Cookies from "./Cookies.ts";
