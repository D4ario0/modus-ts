/**
 * Fetch individual URLs or define named endpoints with shared defaults. Read and
 * validate JSON, return text or bytes, or inspect the unread response.
 *
 * Every request returns an `AsyncResult`. Transport problems, timeouts, aborts, body-read problems and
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
 * Use {@link fetch} for one-off requests and {@link make} for a set of named endpoints
 * that share a base URL, headers and per-route schemas.
 *
 * @example
 * ```ts
 * import { HttpClient } from "@modus.ts/http";
 * import { z } from "zod";
 *
 * const User = z.object({ id: z.string(), name: z.string() });
 *
 * const user = await HttpClient.fetch("https://api.example.com/users/1", { output: User });
 * if (user.ok) console.log(user.value.name);
 * else console.error(user.error._tag);
 * ```
 *
 * @module
 */
import { Result, isPanic, type AsyncResult } from "modus.ts/Result";
import { stringify } from "modus.ts/Json";
import { FetchError, TimeoutError, AbortError, type RequestError, type JsonRequestError } from "./HttpError.ts";
export { FetchError, TimeoutError, AbortError, type RequestError, type JsonRequestError };
import { authorize, retryPolicy, withQuery, type Auth, type TransportHooks, type Query, type Retry } from "./internal/request.ts";
export type { Auth, Query, RequestContext, Retry } from "./internal/request.ts";
import * as MediaType from "./MediaType.ts";
import * as HttpBody from "./HttpBody.ts";
import * as HttpStatus from "./HttpStatus.ts";
export { StatusError } from "./HttpStatus.ts";
export type { ResponseError } from "./HttpStatus.ts";
import { parseAsync, type StandardSchemaV1, type SchemaError, type ValidatorError } from "modus.ts/Schema";
import { sleep } from "modus.ts/Clock";

type JsonBody = Record<string, unknown> | readonly unknown[];

type ValidationError = SchemaError | ValidatorError;

/**
 * Standard HTTP method names. Case sensitive.
 * @category types
 */
export type Method =
  | "GET" | "POST" | "PUT" | "DELETE" | "PATCH" | "HEAD" | "OPTIONS" | "TRACE" | "QUERY";

/**
 * How the response body is read. `"json"` is the default.
 *
 * @category configuration
 */
export type As = "json" | "text" | "bytes" | "response";

/**
 * Run reusable callbacks before the corresponding inline hooks. Inspect response
 * metadata or read a clone to avoid consuming the body. If a completion hook
 * throws or rejects, its `FetchError` replaces the result. A `Panic` propagates.
 * @category configuration
 */
export interface Plugin extends TransportHooks {
  /** Called once after the selected reader and optional validation succeed. */
  onSuccess?(context: { data: unknown; response: Response }): void | Promise<void>;
  /** Called once for the final fetch failure, including decoding and schema errors. */
  onError?(context: { error: JsonRequestError | ValidationError; response?: Response }): void | Promise<void>;
}

/**
 * Request options: the native `RequestInit` plus `modus.ts` extensions.
 *
 * @category configuration
 */
export interface Options extends Omit<RequestInit, "body" | "method">, Plugin {
  /** Replace query keys. Arrays repeat, null removes, undefined leaves a key alone. */
  query?: Query;
  /** Explicit Authorization headers take precedence. Set false to skip inherited auth. */
  auth?: Auth | false;
  /** Additional GET/HEAD attempts on transport failures or transient HTTP statuses. */
  retry?: Retry;
  /** Hooks run in array order before the corresponding inline hook. */
  plugins?: readonly Plugin[];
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
 * @returns The validated value or a {@link JsonRequestError} for request, status, body or JSON
 *   failures. Reported issues return `SchemaError`; a thrown or rejected validator returns `ValidatorError`.
 * @example
 * ```ts
 * import { z } from "zod";
 *
 * const ItemList = z.array(z.object({ id: z.number() }));
 * const items = await HttpClient.fetch("https://api.example.com/items", { output: ItemList });
 * if (items.ok) console.log(items.value.length);
 * else console.error(items.error._tag);
 * ```
 * @category requests
 */
export function fetch<S extends StandardSchemaV1>(
  input: string | URL | Request,
  options: Options & { output: S; as?: "json" },
): AsyncResult<StandardSchemaV1.InferOutput<S>, JsonRequestError | ValidationError>;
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
): AsyncResult<A extends "text" ? string : Uint8Array, JsonRequestError>;
/**
 * Fetch and return the unread `Response` for any HTTP status. Request failures still return errors.
 *
 * @param input - URL, string URL, or `Request`.
 * @param options - Request options with `as: "response"`.
 * @returns `Ok` with the `Response`, or `Err` with a {@link RequestError}.
 * @example
 * ```ts
 * const res = await HttpClient.fetch("https://example.com/health", { as: "response" });
 * if (res.ok && res.value.status === 200) console.log("healthy");
 * ```
 * @category requests
 */
export function fetch(
  input: string | URL | Request,
  options: Options & { as: "response" },
): AsyncResult<Response, RequestError>;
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
): AsyncResult<unknown, JsonRequestError>;
export function fetch(
  input: string | URL | Request,
  options: Options & { output?: StandardSchemaV1 } = {},
): AsyncResult<unknown, JsonRequestError | ValidationError> {
  return Result.fromAsync(execute(input, options));
}

async function execute(input: string | URL | Request, options: Options & { output?: StandardSchemaV1 }) {
  const { as = "json", output, onSuccess, onError, ...init } = options;
  const sent = await request(input, init);
  const result = await Result.gen(function* () {
    const response = yield* sent;
    if (as === "response") return response;
    const ok = yield* checkStatus(response);
    const readers: Record<Exclude<As, "response">, (r: Response) => AsyncResult<unknown, JsonRequestError | ValidationError>> = {
      json: r => output ? HttpBody.decode(output, r) : HttpBody.json(r),
      text: HttpBody.text,
      bytes: HttpBody.bytes,
    };
    return yield* readers[as](ok);
  });
  try {
    for (const hook of [...(init.plugins ?? []), { onSuccess, onError }]) {
      if (!result.ok) {
        await hook.onError?.({ error: result.error, response: sent.ok ? sent.value : undefined });
      } else if (sent.ok) {
        await hook.onSuccess?.({ data: result.value, response: sent.value });
      }
    }
  } catch (cause) {
    if (isPanic(cause)) throw cause;
    return Result.error(new FetchError({ cause, message: "HTTP completion hook failed" }));
  }
  return result;
}

async function request(
  input: string | URL | Request,
  options: Options,
): Promise<Result<Response, RequestError>> {
  const {
    fetch: send, timeoutMs, body, query, auth, retry = 0, plugins = [],
    onRequest, onResponse, onRetry, ...rest
  } = options;
  const init: RequestInit = rest;
  let signal = init.signal === undefined && typeof input === "object" && "signal" in input
    ? input.signal
    : init.signal;
  let timeout: AbortSignal | undefined;
  try {
    const policy = retryPolicy(retry);
    if (!policy.ok) return Result.error(policy.error);
    if (isJsonBody(body)) {
      const encoded = stringify(body);
      if (!encoded.ok) return encoded;
      init.body = encoded.value;
      const inherited = typeof input === "object" && "headers" in input ? input.headers : undefined;
      const headers = new Headers(init.headers ?? inherited);
      if (!headers.has("content-type")) headers.set("content-type", MediaType.json);
      init.headers = headers;
    } else if (body !== undefined) {
      init.body = body;
    }
    if (timeoutMs !== undefined) {
      timeout = AbortSignal.timeout(timeoutMs);
      signal = signal ? AbortSignal.any([signal, timeout]) : timeout;
      init.signal = signal;
    }
    const target = query ? withQuery(input, query) : input;
    const source = target instanceof Request ? target : undefined;
    const method = init.method ?? source?.method ?? "GET";
    const replayable = (method === "GET" || method === "HEAD") && !source?.body && init.body == null;
    const hooks = [...plugins, { onRequest, onResponse, onRetry }];
    const baseHeaders = init.headers ?? source?.headers;
    for (let attempt = 1; ; attempt++) {
      signal?.throwIfAborted();
      const headers = new Headers(baseHeaders);
      if (auth) await authorize(headers, auth);
      const context = { url: source?.url ?? String(target), method, headers, signal, attempt };
      for (const hook of hooks) await hook.onRequest?.(context);
      const attemptInit = auth || hooks.some(h => h.onRequest) ? { ...init, headers } : init;
      signal?.throwIfAborted();
      let response: Response | undefined;
      let cause: unknown;
      try {
        response = await (send ? send(target, attemptInit) : globalThis.fetch(target, attemptInit));
      } catch (error) {
        if (isPanic(error) || signal?.aborted || !replayable) throw error;
        cause = error;
      }
      if (response) {
        for (const hook of hooks) await hook.onResponse?.({ ...context, response });
      }
      const decision = replayable ? policy.value(attempt, response) : undefined;
      if (typeof decision === "object" && !decision.ok) {
        void response?.body?.cancel().catch(() => {});
        return Result.error(decision.error);
      }
      const delay = typeof decision === "object" ? decision.value : decision;
      if (delay === undefined) {
        if (response) return Result.ok(response);
        throw cause;
      }
      // Release discarded bodies without waiting for other branches of a cloned stream.
      void response?.body?.cancel().catch(() => {});
      for (const hook of hooks) await hook.onRetry?.({ ...context, response, cause, delay });
      const waited = await sleep(delay, signal ?? undefined);
      if (!waited.ok) {
        signal?.throwIfAborted();
        return Result.error(new FetchError({ cause: waited.error, message: "Retry wait failed" }));
      }
    }
  } catch (cause) {
    if (isPanic(cause)) throw cause;
    if (signal?.aborted) {
      if (timeout?.aborted && signal.reason === timeout.reason) {
        return Result.error(new TimeoutError({ cause, message: "Request timed out" }));
      }
      return Result.error(new AbortError({ cause, message: "Request aborted" }));
    }
    return Result.error(new FetchError({ cause, message: "Fetch failed" }));
  }
}

/**
 * Return the response for a 2xx status or a {@link HttpStatus.ResponseError}
 * for any other status. Neither path consumes the body.
 * @category inspection
 */
export const checkStatus = (response: Response): Result<Response, HttpStatus.ResponseError> =>
  response.ok ? Result.ok(response) : Result.error(HttpStatus.fromResponse(response));

/**
 * A named endpoint for {@link make}. Use `:name` for a whole dynamic path segment; each such
 * segment becomes a required `params` key on the call.
 *
 * @example
 * ```ts
 * const route: HttpClient.Route = { path: "/users/:id", method: "GET" };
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
  /** Validate and transform call query fields before merging them with defaults. */
  query?: StandardSchemaV1<unknown, Query>;
  /**
   * Schema for the JSON response body. The call returns the validated value; non-2xx is a
   * StatusError. Without `output`, the call returns the unread `Response`.
   */
  output?: StandardSchemaV1;
}

type Param<S extends string> = S extends `:${infer Name}` ? Name : never;
type PathKeys<S extends string> = S extends `${infer Head}/${infer Tail}`
  ? Param<Head> | PathKeys<Tail> : Param<S>;

type CallOptions<R extends Route> = Omit<Options, "method" | "body" | "fetch" | "as" | "query"> &
  (R extends { query: infer S extends StandardSchemaV1 }
    ? { query: StandardSchemaV1.InferInput<S> }
    : { query?: Query }) &
  (R extends { input: infer S extends StandardSchemaV1 }
    ? { body: StandardSchemaV1.InferInput<S> }
    : { body?: Options["body"] }) &
  ([PathKeys<R["path"]>] extends [never] ? {} : {
    params: Record<PathKeys<R["path"]>, string | number>;
  });

type RouteValue<R extends Route> = R extends { output: infer S extends StandardSchemaV1 }
  ? StandardSchemaV1.InferOutput<S> : Response;

type ClientHooks<Routes extends Record<string, Route>> = {
  /** Observe each outgoing request, including retries. */
  onRequest(handler: NonNullable<Plugin["onRequest"]>): Client<Routes>;
  /** Observe response metadata before reading the body. */
  onResponse(handler: NonNullable<Plugin["onResponse"]>): Client<Routes>;
  /** Observe each scheduled retry before the wait. */
  onRetry(handler: NonNullable<Plugin["onRetry"]>): Client<Routes>;
  /** Observe the decoded value or raw Response after the final attempt. */
  onSuccess(handler: (value: RouteValue<Routes[keyof Routes]>, response: Response) => void | Promise<void>): Client<Routes>;
  /** Observe the final failure. A transport failure may have no response. */
  onError(handler: (error: JsonRequestError | ValidationError, response?: Response) => void | Promise<void>): Client<Routes>;
};

/**
 * Typed routes and fluent hooks. Each registration returns a new client.
 * A call takes `{ params, body, headers, ... }` and returns an `AsyncResult`.
 *
 * @category routes
 */
export type Client<Routes extends Record<string, Route>> = ClientHooks<Routes> & {
  [K in keyof Routes]: (
    ...args: {} extends CallOptions<Routes[K]>
      ? [options?: CallOptions<Routes[K]>] : [options: CallOptions<Routes[K]>]
  ) => AsyncResult<
    RouteValue<Routes[K]>,
    (Routes[K] extends { output: StandardSchemaV1 } ? JsonRequestError | ValidationError : RequestError)
      | (Routes[K] extends { input: StandardSchemaV1 } | { query: StandardSchemaV1 } ? ValidationError : never)
  >;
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
 * import { z } from "zod";
 *
 * const NewUser = z.object({ name: z.string() });
 * const UserSchema = NewUser.extend({ id: z.string() });
 * const api = HttpClient.make({
 *   baseURL: "https://api.example.com/v1",
 *   headers: { accept: "application/json" },
 *   routes: {
 *     getUser: { path: "/users/:id", output: UserSchema },
 *     createUser: { path: "/users", method: "POST", input: NewUser, output: UserSchema },
 *   },
 * })
 *   .onSuccess(user => { console.log(user); })
 *   .onError(error => { console.error(error._tag); });
 *
 * const user = await api.getUser({ params: { id: "42" } });
 * ```
 * @category routes
 */
export function make<const Routes extends Record<string, Route>>(
  config: Omit<Options, "method" | "body" | keyof Plugin> & {
    baseURL: string | URL;
    routes: Routes & { [K in keyof Plugin]?: never };
  },
): Client<Routes> {
  const { baseURL, routes, ...defaults } = config;
  const append = (hook: Plugin) => make<Routes>({
    ...config,
    plugins: [...(defaults.plugins ?? []), hook],
  });
  const hooks: ClientHooks<Routes> = {
    onRequest: onRequest => append({ onRequest }),
    onResponse: onResponse => append({ onResponse }),
    onRetry: onRetry => append({ onRetry }),
    onSuccess: handler => append({
      onSuccess: ({ data, response }) => handler(data as RouteValue<Routes[keyof Routes]>, response),
    }),
    onError: handler => append({
      onError: ({ error, response }) => handler(error, response),
    }),
  };
  const base = String(baseURL);
  const client = Object.create(null);
  for (const [name, route] of Object.entries<Route>(routes)) {
    client[name] = ({ params, body, query, ...options }: RouteOptions = {}) => Result.fromAsync(async () => {
      const prepared = Result.try(() => {
        const url = endpoint(base, route.path, params);
        const headers = new Headers(defaults.headers);
        new Headers(options.headers).forEach((value, key) => headers.set(key, value));
        return { url, headers };
      }, cause => new FetchError({ cause, message: "Invalid route or headers" }));
      if (!prepared.ok) return prepared;
      const { url, headers } = prepared.value;
      const init: Omit<Options, "as"> = { ...defaults, ...options, headers, method: route.method ?? "GET" };
      init.plugins = [...(defaults.plugins ?? []), ...(options.plugins ?? [])];
      if (route.query) {
        const parsed = await parseAsync(route.query, query);
        if (!parsed.ok) return parsed;
        query = parsed.value;
      }
      if (query) init.query = { ...defaults.query, ...query };
      if (route.input) {
        const parsed = await parseAsync(route.input, body);
        if (!parsed.ok) return parsed;
        const encoded = stringify(parsed.value);
        if (!encoded.ok) return encoded;
        init.body = encoded.value;
        if (!headers.has("content-type")) headers.set("content-type", MediaType.json);
      } else {
        init.body = body as Options["body"];
      }
      return route.output
        ? fetch(url, { ...init, output: route.output })
        : fetch(url, { ...init, as: "response" });
    });
  }
  return Object.assign(client, hooks);
}
