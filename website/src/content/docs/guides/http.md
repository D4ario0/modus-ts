---
title: Making HTTP requests
description: Fetch JSON with typed failures, validate responses, define named routes and handle cookies.
---

[HttpClient](/api/httpclient/) is a thin layer over the native `fetch`. Instead of throwing, it returns a `Result` with a distinct error for each problem: network failure, cancellation, timeout, an error status or invalid JSON.

## Fetch and validate JSON

Pass a schema as `output`, and the call succeeds only for a 2xx response whose body matches it. Any Standard Schema library works.

```ts
import { HttpClient } from "modus.ts";
import * as z from "zod";

const User = z.object({ id: z.number(), name: z.string() });

const result = await HttpClient.fetch("https://example.com/users/1", {
  output: User,
  timeoutMs: 5000,
});

result.match({
  ok: user => console.log(user.name),
  err: error => console.error(error._tag, error.message),
});
```

A plain object or array passed as `body` is sent as JSON, with `Content-Type: application/json` unless you set another. Native bodies such as `FormData` or `Blob` pass through unchanged.

## Choose how the body is read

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

With `as: "response"`, every HTTP status counts as `Ok`, and only transport failures are errors. Add [checkStatus](/api/httpclient/#checkstatus) when you want to accept only 2xx. Status errors keep the response, so you can still read the error body.

```ts
import { HttpBody, HttpClient, Result } from "modus.ts";

const readText = (url: URL) =>
  Result.gen(async function* () {
    const response = yield* Result.await(HttpClient.fetch(url, { as: "response", timeoutMs: 5000 }));
    const ok = yield* HttpClient.checkStatus(response);
    return HttpBody.text(ok);
  });
```

The timeout covers reading the body too. A body can only be read once. To read it incrementally, iterate over `HttpBody.stream(response)`; leaving the loop early cancels the download.

## Define named routes

[create](/api/httpclient/#create) builds a typed client whose routes share a base URL and default options. Write `:name` for a path parameter. Parameter values are URL-encoded, and empty values, `.` and `..` are rejected.

```ts
const api = HttpClient.create({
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

[Cookies](/api/cookies/) reads and writes cookie header values. It does not keep a cookie jar between requests.

| Task | Helper | Header |
| --- | --- | --- |
| Read one or all incoming cookies | `get` or `parse` | `Cookie` |
| Build an outgoing request | `stringify` | `Cookie` |
| Set or expire a cookie on a response | `serialize` or `remove` | `Set-Cookie` |

### Read a preference

Pass `request.headers.get("cookie")` straight to `Cookies.get`; a missing header is fine. A missing cookie returns `undefined`, so `??` supplies a default, while a cookie set to an empty string is kept.

```ts
import { Cookies } from "modus.ts";

function readTheme(request: Request) {
  return Cookies.get(request.headers.get("cookie"), "theme") ?? "light";
}
```

To read several cookies, parse the header once. If a name appears twice, the first value wins. Values are percent-decoded, and a literal `+` stays a plus sign.

```ts
const cookies = Cookies.parse("theme=dark; city=New%20York; theme=light");
cookies.theme; // "dark"
cookies.city;  // "New York"
```

### Set and expire cookies in one response

This handler saves a theme for one hour and clears an outdated cookie. `Result.all` combines both cookies into one Result, so a single `match` decides the response. Use `headers.append` for each cookie, because `set` would replace the earlier one. To expire a cookie, use the same path and domain it was set with.

```ts
import { Cookies, Result } from "modus.ts";

function saveTheme(theme: "dark" | "light") {
  const scope = { path: "/" };
  const cookies = Result.all([
    Cookies.serialize("theme", theme, { ...scope, maxAge: 3600, sameSite: "lax" }),
    Cookies.remove("oldTheme", scope),
  ]);

  return cookies.match({
    ok: values => {
      const headers = new Headers();
      for (const value of values) headers.append("Set-Cookie", value);
      return new Response(null, { status: 204, headers });
    },
    err: error => new Response(`Could not save theme: ${error.reason._tag}`, { status: 500 }),
  });
}
```

### Build a server-side request

Pass raw values to `stringify`; it encodes each one and joins them into a single header. `stringify`, `serialize` and `remove` all return a `Result`. On failure, `error.reason._tag` names the problem, such as `InvalidCookieName` for a name that contains a space.

```ts
import { Cookies, HttpClient, Result } from "modus.ts";

const response = await Result.gen(async function* () {
  const cookie = yield* Cookies.stringify({ city: "New York", theme: "dark" });
  return HttpClient.fetch("https://example.com/preferences", {
    as: "response",
    headers: { Cookie: cookie }, // city=New%20York; theme=dark
  });
});
// Ok(Response), or the first error: an invalid cookie or a failed request
```
