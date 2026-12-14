/**
 * Fetch with typed failures and opt-in status checks.
 *
 * Every request returns a `Result`. Transport problems, timeouts, aborts, body-read problems and
 * JSON encoding problems are distinct tagged errors. The response body is read according to the
 * `as` option, which defaults to `"json"`:
 *
 * - `"json"` (default): parse JSON, optionally validated by `output`.
 * - `"text"`: UTF-8 text.
 * - `"bytes"`: a `Uint8Array`.
 * - `"response"`: the unread `Response`, with no body read and no status check.
 *
 * For the body modes, a non-2xx status is a {@link HttpStatus.ResponseError} (`NotFoundError` for 404 and so on) and the body is left unread.
 *
 * Use {@link fetch} for one-off requests and {@link create} for a set of named endpoints
 * that share a base URL, headers and per-route schemas.
 *
 * @example
 * ```ts
 * import { HttpClient } from "modus.ts";
 * import { z } from "zod";
 *
 * const User = z.object({ id: z.string(), name: z.string() });
 *
 * const user = await HttpClient.fetch("https://api.example.com/users/1", { output: User });
 * const html = await HttpClient.fetch("https://example.com/", { as: "text" });
 * const raw = await HttpClient.fetch("https://example.com/health", { as: "response" });
 * ```
 *
 * @module
 */
import { Result, TaggedError, isPanic } from "../internal/result.ts";
import * as HttpBody from "./HttpBody.ts";
import * as HttpStatus from "./HttpStatus.ts";
export { StatusError } from "./HttpStatus.ts";
export type { ResponseError } from "./HttpStatus.ts";
import { parseAsync, type StandardSchemaV1, type SchemaError } from "../Schema.ts";
import { stringify, type JsonError } from "../encoding/Json.ts";

/**
 * The network request failed before a response arrived (DNS, connection refused, TLS, and
 * similar). Also used for invalid route input when {@link create} cannot build the URL or headers.
 *
 * @category errors
 */
export class FetchError extends TaggedError("HttpClient.FetchError")<{
  /** The underlying exception. */
  cause: unknown;
  message: string;
}> {}

/**
 * The request exceeded `timeoutMs`. The timeout covers reading the response body too.
 *
 * @category errors
 */
export class TimeoutError extends TaggedError("HttpClient.TimeoutError")<{
  /** The underlying exception. */
  cause: unknown;
  message: string;
}> {}

/**
 * The request was cancelled through the caller's `AbortSignal` (including one carried by a
 * `Request` input).
 *
 * @category errors
 */
export class AbortError extends TaggedError("HttpClient.AbortError")<{
  /** The underlying exception. */
  cause: unknown;
  message: string;
}> {}

type JsonBody = Record<string, unknown> | readonly unknown[];

/** Standard HTTP method names. Case sensitive. */
export type Method =
  | "GET" | "POST" | "PUT" | "DELETE" | "PATCH" | "HEAD" | "OPTIONS" | "TRACE" | "QUERY";

/**
 * How the response body is read. `"json"` is the default.
 *
 * @category options
 */
export type As = "json" | "text" | "bytes" | "response";

/**
 * Request options: the native `RequestInit` plus `modus.ts` extensions.
 *
 * @category options
 */
export interface Options extends Omit<RequestInit, "body" | "method"> {
  method?: Method;
  /**
   * Plain objects and arrays are JSON encoded and get `content-type: application/json`
   * unless set. Native bodies (strings, `FormData`, streams, and so on) pass through unchanged.
   */
  body?: RequestInit["body"] | JsonBody;
  /** A framework-provided or test Fetch implementation. Defaults to `globalThis.fetch`. */
  fetch?: typeof globalThis.fetch;
  /** Native timeout in milliseconds, including consumption of the response body. */
  timeoutMs?: number;
  /** How to read the response body. Defaults to `"json"`. `"response"` skips the read and the status check. */
  as?: As;
}

/**
 * Failures from a request that has no body read, or that reads the response as `"response"`.
 *
 * @category errors
 */
export type RequestError = FetchError | TimeoutError | AbortError | JsonError;

/**
 * Every failure a JSON request can return, with or without schema validation.
 *
 * @category errors
 */
export type JsonRequestError = RequestError | HttpStatus.ResponseError | HttpBody.ReadError;

function isJsonBody(body: Options["body"]): body is JsonBody {
  if (body === null || typeof body !== "object") return false;
  const proto = Object.getPrototypeOf(body);
  return Array.isArray(body) || proto === Object.prototype || proto === null;
}

/**
 * Fetch a response and read its body according to `as` (default `"json"`).
 *
 * Non-2xx responses fail with {@link HttpStatus.ResponseError} and are not read. With `output`, the JSON body
 * is validated by that Standard Schema.
 *
 * @param input - URL, string URL, or `Request`.
 * @param options - Request options. `output` is the schema for the JSON body.
 * @returns `Ok` with the validated JSON value, or `Err` with a request, status, read, JSON or schema error.
 * @example
 * ```ts
 * const items = await HttpClient.fetch("https://api.example.com/items", { output: ItemList });
 * ```
 * @category requests
 */
export function fetch<S extends StandardSchemaV1>(
  input: string | URL | Request,
  options: Options & { output: S; as?: "json" },
): Promise<Result<StandardSchemaV1.InferOutput<S>, JsonRequestError | SchemaError>>;
/**
 * Fetch a response and read its body as UTF-8 text or raw bytes. Non-2xx responses fail with
 * {@link HttpStatus.ResponseError}.
 *
 * @param input - URL, string URL, or `Request`.
 * @param options - Request options with `as` set to `"text"` or `"bytes"`.
 * @returns `Ok` with the text or bytes, or `Err` with a request, status or read error.
 * @example
 * ```ts
 * const html = await HttpClient.fetch("https://example.com/", { as: "text" });
 * const png = await HttpClient.fetch("https://example.com/logo.png", { as: "bytes" });
 * ```
 * @category requests
 */
export function fetch<A extends "text" | "bytes">(
  input: string | URL | Request,
  options: Options & { as: A },
): Promise<Result<A extends "text" ? string : Uint8Array, JsonRequestError>>;
/**
 * Fetch and return the unread `Response` for any HTTP status. Only transport-level failures are `Err`.
 *
 * @param input - URL, string URL, or `Request`.
 * @param options - Request options with `as: "response"`.
 * @returns `Ok` with the `Response`, or `Err` with a {@link RequestError}.
 * @example
 * ```ts
 * const res = await HttpClient.fetch("https://example.com/health", { as: "response" });
 * if (res.isOk() && res.value.status === 200) { ... }
 * ```
 * @category requests
 */
export function fetch(
  input: string | URL | Request,
  options: Options & { as: "response" },
): Promise<Result<Response, RequestError>>;
/**
 * Fetch and read the body as JSON without a schema (the default `as`). The parsed value is `unknown`
 * and must be narrowed before use.
 *
 * @param input - URL, string URL, or `Request`.
 * @param options - Request options.
 * @returns `Ok` with the parsed JSON value, or `Err` with a request, status, read or JSON error.
 * @example
 * ```ts
 * const data = await HttpClient.fetch("https://api.example.com/status");
 * ```
 * @category requests
 */
export function fetch(
  input: string | URL | Request,
  options?: Options & { output?: undefined; as?: "json" },
): Promise<Result<unknown, JsonRequestError>>;
export async function fetch(
  input: string | URL | Request,
  options: Options & { output?: StandardSchemaV1 } = {},
): Promise<Result<unknown, JsonRequestError | SchemaError>> {
  const { as = "json", output, ...init } = options;
  return Result.gen(async function* () {
    const response = yield* Result.await(request(input, init));
    if (as === "response") return Result.ok(response);
    const ok = yield* checkStatus(response);
    const readers: Record<Exclude<As, "response">, (r: Response) => Promise<Result<unknown, JsonRequestError | SchemaError>>> = {
      json: r => output ? HttpBody.decode(output, r) : HttpBody.json(r),
      text: HttpBody.text,
      bytes: HttpBody.bytes,
    };
    return Result.ok(yield* Result.await(readers[as](ok)));
  });
}

async function request(
  input: string | URL | Request,
  options: Options,
): Promise<Result<Response, RequestError>> {
  const { fetch: send, timeoutMs, body, ...rest } = options;
  const init: RequestInit = rest;
  let signal = init.signal === undefined && typeof input === "object" && "signal" in input
    ? input.signal
    : init.signal;
  let timeout: AbortSignal | undefined;
  try {
    if (isJsonBody(body)) {
      const encoded = stringify(body);
      if (encoded.isErr()) return Result.err(encoded.error);
      init.body = encoded.value;
      const inherited = typeof input === "object" && "headers" in input ? input.headers : undefined;
      const headers = new Headers(init.headers ?? inherited);
      if (!headers.has("content-type")) headers.set("content-type", "application/json");
      init.headers = headers;
    } else if (body !== undefined) {
      init.body = body;
    }
    if (timeoutMs !== undefined) {
      timeout = AbortSignal.timeout(timeoutMs);
      signal = signal ? AbortSignal.any([signal, timeout]) : timeout;
      init.signal = signal;
    }
    return Result.ok(await (send ? send(input, init) : globalThis.fetch(input, init)));
  } catch (cause) {
    if (isPanic(cause)) throw cause;
    if (signal?.aborted) {
      if (timeout?.aborted && signal.reason === timeout.reason) {
        return Result.err(new TimeoutError({ cause, message: "Request timed out" }));
      }
      return Result.err(new AbortError({ cause, message: "Request aborted" }));
    }
    return Result.err(new FetchError({ cause, message: "Fetch failed" }));
  }
}

/**
 * Turn a non-2xx response into the {@link HttpStatus.fromResponse} error for its status. A 2xx response passes through unchanged,
 * and the body is never consumed here either way.
 *
 * @param v - The response to check.
 * @returns `Ok` with the same response for 2xx, otherwise `Err` with a {@link HttpStatus.ResponseError}.
 * @example
 * ```ts
 * const res = await HttpClient.fetch(url, { as: "response" });
 * if (res.isOk()) {
 *   const checked = HttpClient.checkStatus(res.value); // Err(NotFoundError) for 404
 * }
 * ```
 * @category responses
 */
export const checkStatus = (v: Response): Result<Response, HttpStatus.ResponseError> =>
  v.ok ? Result.ok(v) : Result.err(HttpStatus.fromResponse(v));

/**
 * A named endpoint for {@link create}. Use `:name` for a whole dynamic path segment; each such
 * segment becomes a required `params` key on the call.
 *
 * @example
 * ```ts
 * const route: Route = { path: "/users/:id", method: "GET", output: UserSchema };
 * ```
 * @category routes
 */
export interface Route {
  /** Path relative to the base URL, such as `/users/:id`. A leading slash is optional. */
  path: string;
  /** HTTP method. Defaults to `"GET"`. Method names are case sensitive. */
  method?: Method;
  /** Schema for the request body. The call's `body` is validated and JSON encoded before sending. */
  input?: StandardSchemaV1;
  /**
   * Schema for the JSON response body. The call returns the validated value; non-2xx is a
   * StatusError. Without `output`, the call returns the unread `Response`.
   */
  output?: StandardSchemaV1;
}

type Param<S extends string> = S extends `:${infer Name}` ? Name : never;
type PathKeys<S extends string> = S extends `${infer Head}/${infer Tail}`
  ? Param<Head> | PathKeys<Tail> : Param<S>;

type CallOptions<R extends Route> = Omit<Options, "method" | "body" | "fetch" | "as"> &
  (R extends { input: infer S extends StandardSchemaV1 }
    ? { body: StandardSchemaV1.InferInput<S> }
    : { body?: Options["body"] }) &
  ([PathKeys<R["path"]>] extends [never] ? {} : {
    params: Record<PathKeys<R["path"]>, string | number>;
  });

/**
 * The typed object returned by {@link create}. Each key is a route name and each value is an
 * async call. A call takes `{ params, body, headers, ... }` and resolves to a `Result`.
 *
 * @category routes
 */
export type Client<Routes extends Record<string, Route>> = {
  [K in keyof Routes]: (
    ...args: {} extends CallOptions<Routes[K]>
      ? [options?: CallOptions<Routes[K]>] : [options: CallOptions<Routes[K]>]
  ) => Promise<Result<
    Routes[K] extends { output: infer S extends StandardSchemaV1 }
      ? StandardSchemaV1.InferOutput<S> : Response,
    (Routes[K] extends { output: StandardSchemaV1 } ? JsonRequestError | SchemaError : RequestError)
      | (Routes[K] extends { input: StandardSchemaV1 } ? SchemaError : never)
  >>;
};

type RouteOptions = Omit<Options, "method" | "body" | "fetch" | "as"> & {
  body?: unknown;
  params?: Record<string, string | number>;
};

function endpoint(base: string, path: string, params: RouteOptions["params"]): URL {
  const segments = path.replace(/^\//, "").split("/").map(segment => {
    if (!segment.startsWith(":")) return segment;
    const key = segment.slice(1);
    const value = params && Object.hasOwn(params, key) ? params[key] : undefined;
    if (value == null || value === "" || value === "." || value === "..") {
      throw new TypeError(`Invalid path parameter: ${key}`);
    }
    return encodeURIComponent(value);
  });
  const url = new URL(base);
  url.pathname = url.pathname.replace(/\/$/, "") + "/" + segments.join("/");
  return url;
}

/**
 * Create named calls that share Fetch defaults. Route paths are appended to the absolute base URL.
 *
 * - Per-call headers override the defaults.
 * - A route with `input` validates and JSON encodes `body` before sending.
 * - A route with `output` reads the JSON body and returns the validated value.
 * - A route without `output` returns the unread `Response`.
 * - Path parameters are percent-encoded. A missing, empty, `.` or `..` value produces a
 *   {@link FetchError} result rather than a request.
 *
 * @param config - The `baseURL` (absolute), shared Fetch options, and the `routes` map.
 * @returns A typed client with one async function per route.
 * @example
 * ```ts
 * const api = HttpClient.create({
 *   baseURL: "https://api.example.com/v1",
 *   headers: { accept: "application/json" },
 *   routes: {
 *     getUser: { path: "/users/:id", output: UserSchema },
 *     createUser: { path: "/users", method: "POST", input: NewUser, output: UserSchema },
 *   },
 * });
 *
 * const user = await api.getUser({ params: { id: "42" } });
 * ```
 * @category routes
 */
export function create<const Routes extends Record<string, Route>>(
  config: Omit<Options, "method" | "body"> & { baseURL: string | URL; routes: Routes },
): Client<Routes> {
  const { baseURL, routes, ...defaults } = config;
  const base = String(baseURL);
  const client = Object.create(null);
  for (const [name, route] of Object.entries(routes)) {
    client[name] = async ({ params, body, ...options }: RouteOptions = {}) => {
      const prepared = Result.try({
        try: () => {
          const url = endpoint(base, route.path, params);
          const headers = new Headers(defaults.headers);
          new Headers(options.headers).forEach((value, key) => headers.set(key, value));
          return { url, headers };
        },
        catch: cause => new FetchError({ cause, message: "Invalid route or headers" }),
      });
      if (prepared.isErr()) return prepared;
      const { url, headers } = prepared.value;
      const init: Omit<Options, "as"> = { ...defaults, ...options, headers, method: route.method ?? "GET" };
      if (route.input) {
        const parsed = await parseAsync(route.input, body);
        if (parsed.isErr()) return parsed;
        const encoded = stringify(parsed.value);
        if (encoded.isErr()) return encoded;
        init.body = encoded.value;
        if (!headers.has("content-type")) headers.set("content-type", "application/json");
      } else {
        init.body = body as Options["body"];
      }
      return route.output
        ? fetch(url, { ...init, output: route.output })
        : fetch(url, { ...init, as: "response" });
    };
  }
  return client;
}
