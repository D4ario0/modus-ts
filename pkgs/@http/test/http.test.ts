import { test } from "node:test";
import assert from "node:assert/strict";
import * as z from "zod";
import * as v from "valibot";
import { Result } from "modus.ts";
import { HttpClient, HttpBody, Url, HttpStatus } from "@modus.ts/http";
import * as http from "@modus.ts/http";
import * as urlModule from "@modus.ts/http/Url";

test("public exports, relative references and origins", () => {
  assert.equal(http.Url, Url);
  assert.equal(urlModule.UrlParams, Url.UrlParams);
  assert.equal("UrlParams" in http, false);
  assert.equal(Url.parse("/abc").isError(), true);
  const url = Url.parse("../abc", "https://example.org/a/b").getOrThrow();
  assert.equal(url.href, "https://example.org/abc");
  assert.ok(Url.isSameOrigin(url, new URL("https://example.org:443")));
  assert.ok(!Url.isSameOrigin(url, new URL("http://example.org")));
  assert.ok(!Url.isSameOrigin(new URL("data:,a"), new URL("data:,b")));
});

test("query edits preserve repeated values, empty strings, fragments and inputs", () => {
  const url = new URL("https://example.org/?a=&b=1&b=2#x");
  const updated = Url.withQuery(url, { b: ["+", "2"], c: "a b" });
  assert.equal(updated.search, "?a=&b=%2B&b=2&c=a+b");
  assert.equal(Url.withoutQuery(updated, ["b"]).href, "https://example.org/?a=&c=a+b#x");
  assert.equal(Url.withoutQuery(updated).href, "https://example.org/#x");
  assert.equal(Url.UrlParams.get(url.searchParams, "a"), "");
  assert.equal(Url.UrlParams.get(url.searchParams, "c"), undefined);
  assert.equal(url.search, "?a=&b=1&b=2");
  const fields = Url.UrlParams.parse("?__proto__=x&tag=a&tag=b");
  assert.deepEqual(Url.UrlParams.toRecord(fields).__proto__, ["x"]);
  assert.deepEqual(Url.UrlParams.decode(v.object({ tag: v.array(v.string()) }), fields).getOrThrow(),
    { tag: ["a", "b"] });
});

test("HTTP status constants and errors", () => {
  assert.equal(HttpStatus.OK, 200);
  assert.equal(HttpStatus.NotFound, 404);
  const err = (status: number) => HttpStatus.fromResponse(new Response(null, { status }));
  assert.ok(err(404) instanceof HttpStatus.NotFoundError);
  assert.equal(err(404)._tag, "HttpStatus.NotFoundError");
  assert.equal(err(429).status, 429);
  assert.ok(err(503) instanceof HttpStatus.ServiceUnavailableError);
  const other = err(418);
  assert.ok(other instanceof HttpStatus.StatusError);
  assert.equal(other.status, 418);
});

test("status errors match by tag, exhaustively and partially", () => {
  const err = (status: number) => HttpStatus.fromResponse(new Response(null, { status }));
  const describe = (e: HttpStatus.ResponseError) => e.match({
    "HttpStatus.BadRequestError": () => "bad",
    "HttpStatus.UnauthorizedError": () => "auth",
    "HttpStatus.ForbiddenError": () => "forbidden",
    "HttpStatus.NotFoundError": () => "missing",
    "HttpStatus.ConflictError": () => "conflict",
    "HttpStatus.UnprocessableContentError": () => "invalid",
    "HttpStatus.TooManyRequestsError": () => "slow down",
    "HttpStatus.BadGatewayError": () => "retry",
    "HttpStatus.ServiceUnavailableError": () => "retry",
    "HttpStatus.GatewayTimeoutError": () => "retry",
    "HttpClient.StatusError": e => `other ${e.status}`,
  });
  assert.deepEqual([404, 503, 418].map(c => describe(err(c))), ["missing", "retry", "other 418"]);
  const partial = (e: HttpStatus.ResponseError) => e._tag === "HttpStatus.NotFoundError" ? null : e;
  assert.equal(partial(err(404)), null);
  assert.equal(partial(err(500)) instanceof HttpStatus.StatusError, true);
});

test("fetch preserves non-success responses and checkStatus leaves them readable", async () => {
  const res = new Response("missing", { status: 404 });
  const r = await HttpClient.fetch("/resource", { as: "response",
    fetch: async () => res,
  });
  assert.equal(r.getOrThrow(), res);
  const checked = HttpClient.checkStatus(res);
  assert.ok(checked.isError());
  assert.equal(await checked.error.response.text(), "missing");
  assert.ok(HttpClient.checkStatus(new Response()).isOk());
});

test("network failures, caller cancellation and timeout are distinct", async () => {
  const failed = await HttpClient.fetch("/", { fetch: async () => { throw new TypeError(); } });
  assert.ok(failed.isError() && failed.error instanceof HttpClient.FetchError);
  const request = new Request("data:,ok", { signal: AbortSignal.abort() });
  const aborted = await HttpClient.fetch(request, { timeoutMs: 1000 });
  assert.ok(aborted.isError() && aborted.error instanceof HttpClient.AbortError);
  const timeout = await HttpClient.fetch("/", {
    timeoutMs: 1,
    fetch: (_, init) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve(new Response()), 500);
      init!.signal!.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(init!.signal!.reason);
      });
    }),
  });
  assert.ok(timeout.isError() && timeout.error instanceof HttpClient.TimeoutError);
});

test("JSON decoding composes in Result.gen and separates read, syntax and validation", async () => {
  const schema = z.string().transform(async s => s.length);
  const response = new Response('"hello"');
  const result = await Result.gen(function* () {
    const n: number = yield* HttpBody.decode(schema, response);
    return n;
  });
  assert.equal(result.getOrThrow(), 5);
  const used = await HttpBody.json(response);
  assert.ok(used.isError() && used.error instanceof HttpBody.ReadError);
  const bad = await HttpBody.decode(schema, new Response("?!"));
  assert.ok(bad.isError() && bad.error._tag === "Json.JsonError");
  const invalid = await HttpBody.decode(schema, new Response("42"));
  assert.ok(invalid.isError() && invalid.error._tag === "SchemaError");
  const request = new Request("https://example.org", { method: "POST", body: "a" });
  assert.deepEqual((await HttpBody.bytes(request)).getOrThrow(), new Uint8Array([97]));
});

test("streams cancel on early exit and report one terminal read failure", async () => {
  let cancelled = false;
  const res = new Response(new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array([42])); },
    cancel() { cancelled = true; },
  }));
  for await (const chunk of HttpBody.stream(res)) {
    assert.equal(chunk.getOrThrow()[0], 42);
    break;
  }
  assert.ok(cancelled);
  assert.equal(res.body?.locked, false);
  const broken = new Response(new ReadableStream({ start(c) { c.error(new Error()); } }));
  const chunks = await Array.fromAsync(HttpBody.stream(broken));
  assert.equal(chunks.length, 1);
  assert.ok(chunks[0].isError());
  assert.deepEqual(await Array.fromAsync(HttpBody.stream(new Response())), []);
});

test("JSON client infers transformed output and only forwards Fetch options", async () => {
  const result = await HttpClient.fetch("/name", {
    output: z.string().transform(async s => s.length),
    method: "POST",
    fetch: async (_, init) => {
      assert.deepEqual(init, { method: "POST" });
      return new Response('"Ada"');
    },
  });
  const length: number = result.getOrThrow();
  assert.equal(length, 3);
  const raw = await HttpClient.fetch("data:application/json,42");
  // @ts-expect-error Unvalidated JSON is unknown.
  const value: number = raw.getOrThrow();
  assert.equal(value, 42);
});

test("JSON client distinguishes status, syntax, validation and transport failures", async () => {
  const rejected = await HttpClient.fetch("/", {
    output: v.number(),
    fetch: async () => new Response("missing", { status: 404 }),
  });
  assert.ok(rejected.isError() && rejected.error instanceof HttpStatus.NotFoundError);
  assert.equal(await rejected.error.response.text(), "missing");
  const empty = await HttpClient.fetch("/", { fetch: async () => new Response(null, { status: 204 }) });
  assert.ok(empty.isError() && empty.error._tag === "Json.JsonError");
  const invalid = await HttpClient.fetch("data:application/json,42", { output: v.string() });
  assert.ok(invalid.isError() && invalid.error._tag === "SchemaError");
  const aborted = await HttpClient.fetch("data:,42", { signal: AbortSignal.abort() });
  assert.ok(aborted.isError() && aborted.error instanceof HttpClient.AbortError);
});

test("request encoding and response validation work independently", async () => {
  const headers = new Headers({ "X-Origin": "test" });
  const echo: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    return Response.json({
      type: request.headers.get("content-type"),
      origin: request.headers.get("x-origin"),
      data: await request.json(),
    });
  };
  const url = "https://example.org";
  const created = await HttpClient.fetch(url, {
    fetch: echo, method: "POST", headers, body: { name: "Ada" },
    output: z.object({ type: z.string(), origin: z.string(), data: z.object({ name: z.string() }) }),
  });
  assert.deepEqual(created.getOrThrow(), {
    type: "application/json", origin: "test", data: { name: "Ada" },
  });
  assert.equal(headers.has("content-type"), false);
  const input = new Request(url, {
    method: "PATCH", headers: { "Content-Type": "application/json-patch+json" },
  });
  const raw = await HttpClient.fetch(input, { fetch: echo, body: [1, 2], as: "response" });
  assert.deepEqual(await raw.getOrThrow().json(), {
    type: "application/json-patch+json", origin: null, data: [1, 2],
  });
});

test("native bodies pass through unchanged", async () => {
  for (const body of ["text", new FormData(), new URLSearchParams(), new Blob(),
    new ArrayBuffer(1), new Uint8Array([1]), new ReadableStream(), null]) {
    const result = await HttpClient.fetch("/", {
      method: "POST", body, as: "response",
      fetch: async (_, init) => {
        assert.equal(init?.body, body);
        assert.equal(init?.headers, undefined);
        return new Response();
      },
    });
    result.getOrThrow();
  }
});

test("serialization errors prevent dispatch", async () => {
  let called = false;
  const failed = await HttpClient.fetch("/", {
    method: "POST", body: { id: 1n },
    fetch: async () => { called = true; return new Response(); },
  });
  assert.ok(failed.isError() && failed.error._tag === "Json.JsonError");
  assert.equal(called, false);
});

test("one client shares defaults and infers each named route independently", async () => {
  const calls: Request[] = [];
  const api = HttpClient.make({
    baseURL: "https://example.org/v1/",
    headers: { "X-App": "default", Accept: "application/json" },
    fetch: async (url, init) => {
      const request = new Request(url, init);
      calls.push(request);
      return Response.json(request.method === "POST" ? await request.json() : { id: 2 });
    },
    routes: {
      getUser: { path: "/users/:id", output: v.object({ id: v.number() }) },
      createUser: {
        method: "POST", path: "/users",
        input: z.object({ id: z.string().min(1).transform(async s => Number(s)) }),
        output: z.object({ id: z.number() }).transform(user => user.id),
      },
      list: { path: "/users" },
    },
  });
  if (false) {
    // @ts-expect-error Path params required
    await api.getUser();
    // @ts-expect-error Input uses the pre-transform type
    await api.createUser({ body: { id: 1 } });
    // @ts-expect-error Schema body required
    await api.createUser();
  }
  const user: { id: number } = (await api.getUser({
    params: { id: "a/b?#" }, headers: { "x-app": "override" },
  })).getOrThrow();
  assert.equal(user.id, 2);
  assert.equal(calls[0].url, "https://example.org/v1/users/a%2Fb%3F%23");
  assert.equal(calls[0].headers.get("X-App"), "override");
  assert.equal(calls[0].headers.get("accept"), "application/json");
  const id: number = (await api.createUser({ body: { id: "7" } })).getOrThrow();
  assert.equal(id, 7);
  assert.equal(calls[1].headers.get("content-type"), "application/json");
  assert.equal(calls[1].headers.get("X-App"), "default");
  const response: Response = (await api.list()).getOrThrow();
  assert.equal(response.status, 200);
  assert.equal(calls[1].url, calls[2].url);
  const invalid = await api.createUser({ body: { id: "" } });
  assert.ok(invalid.isError() && invalid.error._tag === "SchemaError");
  assert.ok((await api.getUser({ params: { id: ".." } })).isError());
  assert.equal(calls.length, 3);
});

test("path joining preserves authority, relative paths, query and hash", () => {
  assert.equal(Url.join("/api///?lang=en#top", "/users/", "/42"), "/api/users/42?lang=en#top");
  assert.equal(Url.join("https://example.org", "a//b", "c?#"), "https://example.org/a//b/c%3F%23");
  assert.equal(Url.join("file:///", "/tmp", "notes"), "file:///tmp/notes");
  assert.equal(Url.join("", "users", "42"), "users/42");
  const base = new URL("https://example.org/api/?id=1");
  const next: URL = Url.join(base, "/items");
  assert.equal(next.href, "https://example.org/api/items?id=1");
  assert.equal(base.pathname, "/api/");
});

test("URL and parameter edits share query encoding for relative references", () => {
  const fields: Url.UrlParams.Fields = { tag: ["a b", "+"], flag: false, n: 0, old: null, keep: undefined };
  const path: string = Url.withQuery("../items?keep=1&old=x#x?y", fields);
  assert.equal(path, "../items?keep=1&tag=a+b&tag=%2B&flag=false&n=0#x?y");
  assert.deepEqual(Url.getQuery(path).tag, ["a b", "+"]);
  assert.equal(Url.withoutQuery(path, ["tag"]), "../items?keep=1&flag=false&n=0#x?y");
  assert.equal(Url.withoutQuery(path), "../items#x?y");
  assert.equal(Url.stringifyQuery(fields), Url.UrlParams.stringify(fields));
  assert.equal(Url.UrlParams.stringify(fields), "tag=a+b&tag=%2B&flag=false&n=0");
});
