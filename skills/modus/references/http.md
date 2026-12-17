# HTTP with Modus

Modules: `HttpClient`, `HttpBody`, `HttpStatus`, `Cookies`, `Url`, `Url.UrlParams`. Import from `@modus.ts/http` or one module such as `@modus.ts/http/HttpClient`. Full API:
`https://d4ario0.github.io/modus-ts/api/httpclient.md` (and `httpbody.md`, `httpstatus.md`, `cookies.md`, `url.md`).

## HttpClient.fetch

Takes native Fetch inputs and options, plus `output` (a Standard Schema), `as`, and `timeoutMs`.
Returns `Promise<Result<…>>`, so inside `Result.gen` write `yield* Result.await(HttpClient.fetch(…))`.

```ts
import { Result } from "modus.ts";
import { HttpBody, HttpClient } from "@modus.ts/http";
import * as z from "zod";

const User = z.object({ id: z.number(), name: z.string() });

// JSON endpoint: the schema decides the success type.
const getUser = (url: URL) => HttpClient.fetch(url, { output: User, timeoutMs: 5000 });

// Plain objects/arrays in `body` are JSON-encoded and get Content-Type: application/json.
const createUser = (url: URL, name: string) =>
  HttpClient.fetch(url, { method: "POST", body: { name }, output: User });

// Keep the Response and decide about the status yourself.
const readUser = (url: URL) =>
  Result.gen(async function* () {
    const response = yield* Result.await(HttpClient.fetch(url, { as: "response", timeoutMs: 5000 }));
    const ok = yield* HttpClient.checkStatus(response);
    return HttpBody.decode(User, ok);
  });
```

| `as` | Success value on 2xx | Status check |
|---|---|---|
| `"json"` (default) | Parsed JSON; with `output`, the validated value; otherwise `unknown` | Yes |
| `"text"` | `string` | Yes |
| `"bytes"` | `Uint8Array` | Yes |
| `"response"` | The unread `Response`, for any status | No; only transport errors are `Err` |

Errors to expect (all tagged, match by `_tag`):

- Non-2xx (except `as: "response"`): `HttpStatus` errors, e.g. `HttpStatus.NotFoundError` (404), `HttpStatus.TooManyRequestsError` (429), `HttpStatus.StatusError` for unmapped codes. They keep the `Response`, so the error body can still be read.
- `HttpClient.FetchError`: the network failed before a response (DNS, refused, TLS).
- `HttpClient.TimeoutError`: `timeoutMs` elapsed. The timeout stays active while the body is read.
- `HttpClient.AbortError`: your `signal` aborted.
- `HttpBody.ReadError`: the body failed after headers arrived.
- `Json.JsonError`: invalid JSON response, or request-body serialization failed (then no request is sent).
- `SchemaError`: the response didn't match `output`.

To use a framework's `fetch` (relative URLs, request context), pass it as the `fetch` option.

Bodies are read once. To stream, use `as: "response"` and iterate `HttpBody.stream(response)`; breaking out of the loop cancels the reader.

## Named routes

```ts
const api = HttpClient.make({
  baseURL: "https://example.com/api",
  headers: { authorization: `Bearer ${token}` },
  timeoutMs: 5000,
  routes: {
    getUser: { path: "/users/:id", output: User },
    createUser: { path: "/users", method: "POST", input: z.object({ name: z.string() }), output: User },
  },
});

const user = await api.getUser({ params: { id: 1 } });          // Result<User, …>
const created = await api.createUser({ body: { name: "Ada" } });
```

- `:name` stands for one whole path segment. Values are URL-encoded; empty, `.` and `..` are rejected.
- `input` validates `body` and encodes it as JSON. `output` validates the response like `fetch`. A route without `output` resolves to the unread `Response` for any status.
- Headers passed to a call override the defaults.

## Reading incoming requests (server side)

`HttpBody.text`, `HttpBody.bytes`, `HttpBody.json` and `HttpBody.decode(schema, requestOrResponse)` read a native `Request` or `Response` once and return a Result. Map the errors to a status at the route handler:

```ts
const handler = async (req: Request) =>
  (await HttpBody.decode(Signup, req)).match({
    ok: signup => Response.json(signup, { status: 201 }),
    err: error => error.match({
      "HttpBody.ReadError": () => new Response(null, { status: 400 }),
      "Json.JsonError": () => Response.json({ message: "Body must be JSON" }, { status: 400 }),
      SchemaError: e => Response.json({ message: e.message }, { status: 422 }),
    }),
  });
```

`HttpBody.decode` validates with `parseAsync`, so its union is `ReadError | Json.JsonError | SchemaError` (no `AsyncSchemaError`). Check the exact union in the JSDoc before writing any exhaustive match: an extra or missing handler is a type error. `HttpStatus` also exports status constants (`HttpStatus.NotFound === 404`, `HttpStatus.UnprocessableContent`, …) for readable response codes.

## URLs and query parameters

- `Url.parse(text, base?)` → `Result<URL, Url.ParseError>`.
- `Url.UrlParams.get(params, key)` → `string | undefined`. `Url.UrlParams.set(params, fields)` returns new params. `Url.UrlParams.toRecord(params)` → `Record<string, string[]>`.
- `Url.UrlParams.decode(schema, params)` gives the schema an **array of strings for every present key**, even when it appears once. The schema decides how to handle duplicates and how to convert strings to numbers or booleans.

## Cookies

```ts
import { Cookies } from "@modus.ts/http";

const jar = Cookies.CookieJar.fromRequest(req); // or fromHeader(header)
jar.get("theme");                                // "dark" | undefined; a cookie set to "" is kept
jar.set("theme", "dark", { path: "/", maxAge: 3600 });
jar.delete("old", { path: "/" });
jar.applyTo(headers);                            // Result<void, CookiesError>; appends one Set-Cookie per change
```

Nothing is validated until `applyTo`, which appends nothing when any change is invalid. To expire a cookie, reuse its original `path` and `domain`.
`Duration.toSeconds(d)` gives a `maxAge`; `Duration.toMillis(d)` gives a `timeoutMs`.

## Retrying requests

Wrap the call in `Schedule.retry` and stop retrying on errors that won't improve:

```ts
import { Schedule } from "modus.ts";
import { HttpClient } from "@modus.ts/http";

const policy = Schedule.whileError(
  Schedule.jitter(Schedule.exponential(200, { retries: 3 })),
  error => error._tag === "HttpStatus.TooManyRequestsError" || error._tag === "HttpClient.TimeoutError"
    || error._tag === "HttpClient.FetchError",
);
const user = await Schedule.retry(policy, () => HttpClient.fetch(url, { output: User, timeoutMs: 5000 }));
```
