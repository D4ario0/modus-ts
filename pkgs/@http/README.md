# @modus.ts/http

`pnpm add modus.ts @modus.ts/http @modus.ts/persistence`

Import from `@modus.ts/http` or one module such as `@modus.ts/http/HttpBody`. The client takes
native Fetch inputs and options. To use a framework's `fetch` (for relative URLs or request context),
pass it as the `fetch` option.

This package uses `modus.ts` 1.0.0. Requests, named routes and body readers return
`AsyncResult`. Chain `.map()` or `.flatMap()` directly, or await a `Result` and
check `.ok`. A schema mismatch returns `SchemaError`. A validator that throws
or rejects returns `ValidatorError` with its original cause.

```ts
import { Result } from "modus.ts";
import { HttpBody, HttpClient } from "@modus.ts/http";
import * as z from "zod";

const User = z.object({ id: z.number(), name: z.string() });

// A JSON endpoint: the schema decides the success type.
const getUser = (url: URL) => HttpClient.fetch(url, { output: User, timeoutMs: 5000 });

const createUser = (url: URL, name: string) =>
  HttpClient.fetch(url, { method: "POST", body: { name }, output: User });

// Keep the response and decide about the status yourself.
const readUser = (url: URL) =>
  Result.gen(function* () {
    const response = yield* HttpClient.fetch(url, { as: "response", timeoutMs: 5000 });
    const ok = yield* HttpClient.checkStatus(response);
    return yield* HttpBody.decode(User, ok);
  });
```

`as` chooses how the body is read:

| `as` | Result on 2xx | Status check |
|---|---|---|
| `"json"` (default) | The parsed JSON. With `output`, the validated value. Without it, `unknown`. | Yes |
| `"text"` | A `string` | Yes |
| `"bytes"` | A `Uint8Array` | Yes |
| `"response"` | The unread `Response`, for any status | No. Request failures still return errors. |

Other behavior to know:

- **Non-2xx is an error.** Except for `as: "response"`, a non-2xx status returns a tagged error from `HttpStatus` (`NotFoundError` for 404, `TooManyRequestsError` for 429, `StatusError` for unmapped codes; match them with `err.match({...})` or check `err._tag`).
  It keeps the `Response`, so you can still read the error body.
- **Request bodies.** Plain objects and arrays are serialized to JSON, and `Content-Type: application/json`
  is added unless you set one. Native Fetch bodies pass through unchanged. If serialization fails you get a
  `JsonError` and no request is sent.
- **Timeouts** stay active while the body is read. A failure after headers arrive is an `HttpBody.ReadError`
  with the underlying cause. A timeout is `TimeoutError`, and an abort through your `signal` is `AbortError`.
- **Bodies are read once.** To read incrementally, use `as: "response"` and iterate `HttpBody.stream(response)`.
  Breaking out of the loop cancels the reader.

### Media types

Use `MediaType` constants with native headers and framework response builders.
The helpers inspect a single Content-Type value and leave the body unread.

```ts
import { MediaType } from "@modus.ts/http";

const headers = new Headers({ "Content-Type": MediaType.xml });
const contentType = headers.get("content-type");
MediaType.isXml(contentType); // true
MediaType.isJson("application/problem+json"); // true
MediaType.parse("text/csv; charset=UTF-8").getOrThrow().parameters.charset; // "UTF-8"
```

Missing or malformed values return `Err(MediaType.ParseError)` from `parse` and
`false` from the predicates. For XML, request `as: "text"` and pass the resulting
string to `Xml.parse` from `@modus.ts/encoding`.

### Forms and uploads

Pass a native form as the request body. Fetch sets the multipart boundary, so
leave the Content-Type header unset.

```ts
import { FormData, HttpClient } from "@modus.ts/http";

function upload(files: File[]) {
  const body = FormData.fromRecord({ title: "Notes", attachment: files });
  return HttpClient.fetch("/uploads", { method: "POST", body, as: "response" });
}
```

On the server, read the body once with `HttpBody.formData(request)`. After checking
the result, use `FormData.getString(form, "title")` and `FormData.getFiles(form, "attachment")`.
The single-value getters return the first matching type or `undefined`.

`FormData.decode(schema, form)` and `decodeAsync` validate the same grouped fields as
`toRecord`. Each present key holds an array, even for one value. For example, a Zod
schema for this upload is `z.object({ title: z.array(z.string()).length(1), attachment: z.array(z.file()).min(1) })`.

`set`, `append` and `remove` return copies. `merge` concatenates forms in order and
keeps duplicate names.

### Query parameters, authentication and retries

Use the same options on a single fetch or a client. A route's query schema checks the
caller's fields before dispatch. Its transformed values override client defaults.

```ts
import { HttpClient } from "@modus.ts/http";
import { Schedule } from "modus.ts";
import * as z from "zod";

const searchClient = (getToken: () => Promise<string>) => HttpClient.make({
  baseURL: "https://api.example.org/v1",
  auth: { type: "Bearer", token: getToken },
  query: { locale: "en" },
  timeoutMs: 5000,
  retry: Schedule.fixed(300, { retries: 2 }),
  routes: {
    search: {
      path: "/projects/:id/items",
      query: z.object({ page: z.number().int().positive(), tag: z.array(z.string()) }),
      output: z.array(z.object({ name: z.string() })),
    },
  },
})
  .onRequest(({ headers }) => { headers.set("x-request-id", crypto.randomUUID()); })
  .onSuccess(items => { console.log(items.length); })
  .onError(error => { console.error(error._tag); });

const search = (token: string) => searchClient(async () => token).search({
  params: { id: "demo" },
  query: { page: 1, tag: ["red", "blue"] },
});
```

- Query arrays repeat the key. Use `null` or an empty array to remove a key and
  `undefined` to leave the URL value alone.
- Bearer token providers run on every attempt. Basic and Custom auth are also supported.
  An explicit Authorization header wins. Pass `auth: false` to disable a client's auth provider.
- Retries are off by default. A number sets the extra attempts with exponential backoff
  starting at 250 ms and capped at 30 seconds. A Modus schedule can set a different delay
  or stop early. Invalid schedules return `Schedule.InvalidPolicy`. Only bodyless GET and HEAD requests retry, on transport failures or
  HTTP 408, 429, 500, 502, 503 and 504. The timeout spans attempts and waits.
- Share callbacks in a `plugins` array. Client plugins run first, then fluent hooks,
  call plugins and call callbacks. Each attempt runs `onRequest` and each received response
  runs `onResponse`. Read a clone if the hook needs the body. `onRetry` runs before a wait.
- Each fluent hook returns a new client. Repeated registrations run in order.
  The five hook names are reserved as client methods.
- After dispatch, `onSuccess(value, response)` receives the transformed value or raw
  response. `onError(error, response)` receives the final failure and the response
  when available. Raw response mode treats every status as success.
  Route parameter and input validation failures return before these hooks run.

### Named routes

`HttpClient.make` builds typed calls that share a base URL and Fetch defaults. A `:name` in a
path stands for one whole path segment.

```ts
import { HttpClient } from "@modus.ts/http";
import * as z from "zod";

const User = z.object({ id: z.number(), name: z.string() });
const api = HttpClient.make({
  baseURL: "https://example.com/api",
  headers: { authorization: "Bearer token" },
  timeoutMs: 5000,
  routes: {
    getUser: { path: "/users/:id", output: User },
    createUser: {
      path: "/users",
      method: "POST",
      input: z.object({ name: z.string() }),
      output: User,
    },
  },
});

const user = await api.getUser({ params: { id: 1 } });          // Result<User, …>
const created = await api.createUser({ body: { name: "Ada" } });
```

- Path values are URL-encoded. Empty, `.` and `..` values are rejected.
- A route with `input` validates `body` and encodes it as JSON.
- A route with `output` validates the response, exactly like `HttpClient.fetch`. A route without `output`
  resolves to the unread `Response` for any status.
- Headers passed to a call override the defaults.

### Cookies

Adapt the framework's cookies once per request. The framework owns the reads
and response writes.

```ts
import { Cookies } from "@modus.ts/http";

declare const cookies: Cookies.CookieJar;
const jar = Cookies.CookieJar.make({
  get: name => cookies.get(name),
  set: (name, value, options) => cookies.set(name, value, options),
  delete: (name, options) => cookies.delete(name, options),
});
```

If the framework already implements `Cookies.CookieJar`, pass it directly to
`Cookies.CookieJar.make(cookies)`.

Use `Cookies.get` for one request cookie or `Cookies.parse` for all of them.
Both accept a missing header. An empty cookie has the value `""`.

```ts
import { Cookies } from "@modus.ts/http";

Cookies.get("theme=dark; lang=en", "theme"); // "dark"
Cookies.parse("city=New%20York; lang=en"); // { city: "New York", lang: "en" }
Cookies.stringify({ city: "New York", lang: "en" }); // Ok("city=New%20York; lang=en")
```

For responses, append each `Set-Cookie` value separately. To expire a cookie,
reuse its original path and domain.

```ts
import { Cookies } from "@modus.ts/http";

function themeResponse(theme: "dark" | "light" | null) {
  const scope = { path: "/" };
  const cookie = theme === null
    ? Cookies.remove("theme", scope)
    : Cookies.serialize("theme", theme, { ...scope, maxAge: 3600 });

  return cookie.ok
    ? new Response(null, { headers: { "Set-Cookie": cookie.value } })
    : new Response(cookie.error.reason._tag, { status: 500 });
}
```

### URLs and query parameters

Query helpers live under `Url.UrlParams`.

```ts
import { Url } from "@modus.ts/http";

const path = Url.join("/api/?locale=en#top", "/items");
const link = Url.withQuery(path, { page: 2, tag: ["a", "b"] });
// /api/items?locale=en&page=2&tag=a&tag=b#top
Url.getQuery(link).tag; // ["a", "b"]
Url.UrlParams.stringify({ q: "tea & coffee" }); // "q=tea+%26+coffee"
```

Query edits return a string for a string input and a fresh URL for a URL input.
Use null or an empty array to remove a field. Undefined leaves it unchanged.

`Url.UrlParams.decode(schema, params)` hands the schema an array of strings for every key that is
present, even when it appears once. Absent keys are missing. The schema decides how to handle
duplicates and how to convert strings into numbers or booleans.

## Errors

Import `isHttpError` and the `HttpError` union type from `@modus.ts/http`.
The guard recognizes HTTP-specific errors. JSON, schedule and schema failures
keep their own tags. Import `JsonError` from `@modus.ts/http` for constructor
checks. It shares the `Json.JsonError` constructor with `modus.ts/Json`.

The shared constructors in `@modus.ts/http/HttpError` are also available through
their original modules. For example, `HttpStatus.NotFoundError` retains its original `_tag`.
