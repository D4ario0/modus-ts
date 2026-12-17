---
title: Making HTTP requests
description: Fetch JSON with typed failures, validate responses, define named routes and handle cookies.
---

Use these recipes to call HTTP APIs, read request bodies and handle cookies without `try`/`catch`. Install `@modus.ts/http` next to `modus.ts`:

```ts
import { Cookies, FormData, HttpBody, HttpClient, HttpStatus, Url } from "@modus.ts/http";
import * as MediaType from "@modus.ts/http/MediaType";
```

`HttpClient` is a thin layer over the native `fetch`. Instead of throwing, it returns an `AsyncResult` with a distinct error for each problem: network failure, cancellation, timeout, an error status or invalid JSON. Await it to get a `Result`, or `yield*` it inside an async `Result.gen`.

## Fetch and validate JSON

Pass a schema as `output`, and the call succeeds only for a 2xx response whose body matches it. Any Standard Schema library works.

```ts
import { HttpClient } from "@modus.ts/http";
import * as z from "zod";

const User = z.object({ id: z.number(), name: z.string() });

const result = await HttpClient.fetch("https://example.com/users/1", {
  output: User,
  timeoutMs: 5000,
});

result.fold(
  user => console.log(user.name),
  error => console.error(error._tag, error.message),
);
```

A plain object or array passed as `body` is sent as JSON, with `Content-Type: application/json` unless you set another. Native bodies such as `FormData` or `Blob` pass through unchanged.

## Check a Content-Type

Use `MediaType` constants with native headers and framework response builders.
The helpers inspect a single Content-Type value and leave the body unread.

```ts
import * as MediaType from "@modus.ts/http/MediaType";

const headers = new Headers({ "Content-Type": MediaType.xml });
const contentType = headers.get("content-type");
MediaType.isXml(contentType); // true
MediaType.isJson("application/problem+json"); // true
MediaType.parse("text/csv; charset=UTF-8").getOrThrow().parameters.charset; // "UTF-8"
```

Missing or malformed values return `Err(MediaType.ParseError)` from `parse` and
`false` from the predicates. For XML, request `as: "text"` and pass the resulting
string to `Xml.parse` from `@modus.ts/encoding`.

## Send and read forms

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

## Add query parameters, authentication and retries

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
  or stop early. Only bodyless GET and HEAD requests retry, on transport failures or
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

## Read the body as text or bytes

The `as` option chooses how the body is read, and defaults to `"json"`. Every mode except `"response"` also checks the status, so a 404 arrives as a `NotFoundError` rather than a body you have to inspect. Status codes without their own error type become a `StatusError`.

| `as` | Result on 2xx |
|---|---|
| `"json"` (default) | The parsed JSON, validated when you pass `output`, otherwise `unknown` |
| `"text"` | A `string` |
| `"bytes"` | A `Uint8Array` |
| `"response"` | The unread `Response`, whatever the status |

```ts
const page = await HttpClient.fetch("https://example.com/", { as: "text" });
```

## Keep the response

With `as: "response"`, every HTTP status counts as `Ok`, and only transport failures are errors. Add `HttpClient.checkStatus` when you want to accept only 2xx. Status errors keep the response, so you can still read the error body.

```ts
import { Result } from "modus.ts";
import { HttpBody, HttpClient } from "@modus.ts/http";

const readText = (url: URL) =>
  Result.gen(async function* () {
    const response = yield* HttpClient.fetch(url, { as: "response", timeoutMs: 5000 });
    const ok = yield* HttpClient.checkStatus(response);
    return HttpBody.text(ok);
  });
```

The timeout covers reading the body too. A body can only be read once. To read it incrementally, iterate over `HttpBody.stream(response)`; leaving the loop early cancels the download.

## Define named routes

`HttpClient.make` builds a typed client whose routes share a base URL and default options. Write `:name` for a path parameter. Parameter values are URL-encoded, and empty values, `.` and `..` are rejected.

```ts
const api = HttpClient.make({
  baseURL: "https://example.com/api",
  headers: { authorization: "Bearer token" },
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

const user = await api.getUser({ params: { id: 1 } });
const created = await api.createUser({ body: { name: "Ada" } });
```

Each route gets its own argument and result types. An `input` schema validates `body` before it is sent, and a route without `output` returns the unread `Response`. Headers passed to a single call override the defaults.

## Read and write cookies

A `CookieJar` reads the incoming `Cookie` header and records the cookies you set or delete. `applyTo(headers)` then validates every change and appends one `Set-Cookie` header per cookie, so you never build header strings. The jar is per request and keeps nothing between requests.

| Task | Call |
| --- | --- |
| Read one or all incoming cookies | `jar.get(name)`, `jar.getAll()` |
| Set a cookie | `jar.set(name, value, options?)` |
| Expire a cookie | `jar.delete(name, options?)` |
| Write the response headers | `jar.applyTo(headers)` |

### Read a preference

`CookieJar.fromRequest(request)` reads the `Cookie` header. A missing cookie returns `undefined`, so `??` supplies a default, while a cookie set to an empty string is kept. If a name appears twice, the first value wins. Values are percent-decoded, and a literal `+` stays a plus sign.

```ts
import { Cookies } from "@modus.ts/http";

function readTheme(request: Request) {
  return Cookies.CookieJar.fromRequest(request).get("theme") ?? "light";
}
```

If your runtime gives you the header as a string, use `CookieJar.fromHeader(header)`, which also accepts `null`.

### Set and expire cookies in one response

This handler saves a theme for one hour and clears an outdated cookie. Reads see the jar's own changes, and the last change for a name wins. `applyTo` returns a `Result`: on a bad name, value or attribute it appends nothing and `error.reason._tag` names the problem, such as `InvalidCookieName`. To expire a cookie, use the same path and domain it was set with.

```ts
import { Cookies } from "@modus.ts/http";

function saveTheme(request: Request, theme: "dark" | "light") {
  const jar = Cookies.CookieJar.fromRequest(request);
  const scope = { path: "/" };
  jar.set("theme", theme, { ...scope, maxAge: 3600, sameSite: "lax" });
  jar.delete("oldTheme", scope);

  const headers = new Headers();
  return jar.applyTo(headers).fold(
    () => new Response(null, { status: 204, headers }),
    error => new Response(`Could not save theme: ${error.reason._tag}`, { status: 500 }),
  );
}
```

### Use a framework's cookies

Frameworks already own request cookies. `CookieJar.make(adapter)` wraps an object with `get`, `set` and `delete` so the same code runs against it. TanStack Start's `getCookie` and `setCookie` from `@tanstack/react-start/server` fit `get` and `set` as they are. SvelteKit's `event.cookies` and Astro's `cookies` use the same method names, though Astro's `get` returns an `AstroCookie`, so adapt it with `get: name => cookies.get(name)?.value`. A plain-request jar from `fromRequest` also satisfies the `CookieJar` type.

### Send cookies on an outgoing request

There is no helper for the outgoing `Cookie` header. Encode each value and join the pairs yourself.

```ts
import { HttpClient } from "@modus.ts/http";

const cookies = { city: "New York", theme: "dark" };
const cookie = Object.entries(cookies)
  .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
  .join("; "); // city=New%20York; theme=dark

const response = await HttpClient.fetch("https://example.com/preferences", {
  as: "response",
  headers: { Cookie: cookie },
});
```
