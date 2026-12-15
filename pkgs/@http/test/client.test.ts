import { test } from "node:test";
import assert from "node:assert/strict";
import { fixed } from "modus.ts/Schedule";
import { HttpClient } from "@modus.ts/http";
import * as z from "zod";

test("query fields preserve relative URLs, fragments and repeated values", async () => {
  const result = await HttpClient.fetch("/items?a=1&tag=old&drop=x#details", {
    query: { tag: ["a b", "c&d"], active: false, page: 0, drop: null, a: undefined },
    fetch: async (url, init) => {
      assert.equal(url, "/items?a=1&tag=a+b&tag=c%26d&active=false&page=0#details");
      assert.deepEqual(init, {});
      return Response.json(true);
    },
  });
  assert.equal(result.getOrThrow(), true);
});

test("named queries infer input and output and reject invalid fields before dispatch", async () => {
  let calls = 0;
  const api = HttpClient.make({
    baseURL: "https://example.org/api",
    query: { locale: "en", page: 0 },
    routes: {
      list: {
        path: "/items/:category",
        query: z.object({ page: z.string().regex(/^\d+$/).transform(Number) }),
        output: z.array(z.string()),
      },
    },
    fetch: async (url) => {
      calls++;
      assert.equal(String(url), "https://example.org/api/items/a%2Fb?locale=en&page=2");
      return Response.json(["one"]);
    },
  });
  const params = { category: "a/b" };
  if (false) {
    // @ts-expect-error The query is required.
    await api.list({ params });
    // @ts-expect-error Calls take pre-transform strings.
    await api.list({ params, query: { page: 2 } });
  }
  const items: string[] = (await api.list({ params, query: { page: "02" } })).getOrThrow();
  assert.deepEqual(items, ["one"]);
  const invalid = await api.list({ params, query: { page: "bad" } });
  assert.ok(invalid.isError() && invalid.error._tag === "SchemaError");
  assert.equal(calls, 1);
});

test("plugins compose with client and call hooks, refreshing auth on retry", async () => {
  const log: string[] = [];
  let token = 0;
  const api = HttpClient.make({
    baseURL: "https://example.org",
    routes: { get: { path: "/items", output: z.number() } },
    auth: { type: "Bearer", token: async () => String(++token) },
    retry: fixed(0, { retries: 1 }),
    plugins: [{
      onRequest({ attempt, headers }) {
        log.push("plugin" + attempt);
        headers.append("x-trace", String(attempt));
      },
      onResponse({ response }) { log.push(String(response.status)); },
    }],
    fetch: async (_, init) => {
      const headers = new Headers(init?.headers);
      assert.equal(headers.get("authorization"), "Bearer " + token);
      assert.equal(headers.get("x-trace"), String(token));
      return token === 1 ? new Response("busy", { status: 503 }) : Response.json(42);
    },
  })
    .onRequest(() => { log.push("client"); })
    .onRetry(({ delay }) => { log.push("retry" + delay); });
  assert.equal((await api.get({ onRequest() { log.push("call"); } })).getOrThrow(), 42);
  assert.deepEqual(log, ["plugin1", "client", "call", "503", "retry0", "plugin2", "client", "call", "200"]);
});

test("explicit headers override auth and Request inputs retain their metadata", async () => {
  const original = new Request("https://example.org/", { headers: { Authorization: "Custom a" } });
  const result = await HttpClient.fetch(original, {
    query: { id: 1 },
    auth: { type: "Bearer", token: () => { throw Error("unexpected token lookup"); } },
    fetch: async (url, init) => {
      const req = new Request(url, init);
      assert.equal(req.url, "https://example.org/?id=1");
      return Response.json(req.headers.get("authorization"));
    },
  });
  assert.equal(result.getOrThrow(), "Custom a");
  assert.equal(original.url, "https://example.org/");
});

test("retry transport errors, never replay writes, and leave the final response readable", async () => {
  for (const method of ["GET", "POST"] as const) {
    let calls = 0;
    const result = await HttpClient.fetch("/", {
      method, retry: fixed(0, { retries: 2 }),
      fetch: async () => {
        calls++;
        if (method === "GET" && calls === 1) throw new TypeError("offline");
        return new Response("later", { status: 503 });
      },
    });
    assert.equal(calls, method === "GET" ? 3 : 1);
    assert.ok(result.isError() && "response" in result.error);
    assert.equal(await result.error.response.text(), "later");
  }
});

test("abort interrupts backoff without dispatching again", async () => {
  const controller = new AbortController();
  let calls = 0;
  const result = await HttpClient.fetch("/", {
    signal: controller.signal, retry: 2,
    onRetry() { setTimeout(() => controller.abort(), 1); },
    fetch: async () => { calls++; throw Error("offline"); },
  });
  assert.ok(result.isError() && result.error instanceof HttpClient.AbortError);
  assert.equal(calls, 1);
});

test("completion hooks see the transformed value or final error exactly once", async () => {
  const log: unknown[] = [];
  const plugin: HttpClient.Plugin = {
    onSuccess({ data }) { log.push(data); },
    onError({ error }) { log.push(error._tag); },
  };
  const api = HttpClient.make({
    baseURL: "https://example.org",
    plugins: [plugin],
    routes: { user: { path: "/user", output: z.string().transform(s => s.length) } },
    fetch: async () => Response.json("Ada"),
  });
  assert.equal((await api.user({ onSuccess() { log.push("done"); } })).getOrThrow(), 3);
  const invalid = await HttpClient.fetch("/", {
    ...plugin, output: z.number(), fetch: async () => Response.json("Ada"),
  });
  assert.ok(invalid.isError());
  const offline = await HttpClient.fetch("/", {
    ...plugin, retry: fixed(0, { retries: 1 }), fetch: async () => { throw Error("offline"); },
  });
  assert.ok(offline.isError());
  assert.deepEqual(log, [3, "done", "SchemaError", "HttpClient.FetchError"]);
});

test("Basic, custom, and disabled auth are scoped to each call", async () => {
  const api = HttpClient.make({
    baseURL: "https://example.org",
    auth: { type: "Basic", username: "foo", password: "bar" },
    routes: { check: { path: "/", output: z.string().nullable() } },
    fetch: async (_, init) => Response.json(new Headers(init?.headers).get("authorization")),
  });
  assert.equal((await api.check()).getOrThrow(), "Basic Zm9vOmJhcg==");
  assert.equal((await api.check({ auth: false })).getOrThrow(), null);
  assert.equal((await api.check({ auth: { type: "Custom", prefix: "Token", value: "abc" } })).getOrThrow(), "Token abc");
});

test("one timeout covers retry backoff and ordinary client errors are not retried", async () => {
  let calls = 0;
  const options = { retry: 1, fetch: async () => { calls++; return new Response(null, { status: 404 }); } };
  assert.ok((await HttpClient.fetch("/", options)).isError());
  assert.equal(calls, 1);
  const timeout = await HttpClient.fetch("/", {
    retry: 1, timeoutMs: 10, fetch: async () => new Response(null, { status: 429 }),
  });
  assert.ok(timeout.isError() && timeout.error instanceof HttpClient.TimeoutError);
});

test("invalid retry settings fail before dispatch and invalid decisions stop retries", async () => {
  let calls = 0;
  const fetch = async () => { calls++; return new Response("busy", { status: 503 }); };
  for (const retry of [-1, fixed(-1, { retries: 1 })]) {
    const result = await HttpClient.fetch("/items", { retry, fetch });
    assert.ok(!result.ok && result.error._tag === "Schedule.InvalidPolicy");
  }
  assert.equal(calls, 0);
  const result = await HttpClient.fetch("/items", { retry: () => NaN, fetch });
  assert.ok(!result.ok && result.error._tag === "Schedule.InvalidPolicy");
  assert.equal(calls, 1);
});

test("fetch and named routes chain before await and preserve validator defects", async () => {
  const fetch = async () => Response.json("hello");
  const length = await HttpClient.fetch("/items", { fetch, output: z.string() }).map(s => s.length);
  assert.equal(length.getOrThrow(), 5);
  const cause = new Error("validator failed");
  const output = {
    "~standard": { version: 1, vendor: "test", validate: async () => { throw cause; } },
  } as const;
  const api = HttpClient.make({
    baseURL: "https://example.org", fetch, routes: { read: { path: "/items", output } },
  });
  const failed = await api.read().map(() => assert.fail("unexpected success"));
  assert.ok(!failed.ok && failed.error._tag === "ValidatorError");
  assert.equal(failed.error.cause, cause);
});

test("fluent hooks preserve typed values, await handlers and isolate derived clients", async () => {
  const events: string[] = [];
  const base = HttpClient.make({
    baseURL: "https://example.org",
    routes: { user: { path: "/users/:id", output: z.string().transform(s => s.length) } },
    fetch: async () => Response.json("Ada"),
  });
  const client = base
    .onResponse(({ response }) => { events.push("response " + response.status); })
    .onSuccess(async (length, response) => {
      await Promise.resolve();
      events.push(length.toFixed(1) + " " + response.status);
    })
    .onSuccess(() => { events.push("second"); })
    .onError(() => { assert.fail("unexpected failure"); });
  const options = { params: { id: 42 } };
  await base.user(options);
  assert.deepEqual(events, []);
  const result = await client.user(options).map(length => length * 2);
  assert.equal(result.getOrThrow(), 6);
  assert.deepEqual(events, ["response 200", "3.0 200", "second"]);
  if (false) {
    // @ts-expect-error Fluent registration preserves the required path parameter.
    client.user();
    // @ts-expect-error Hooks are registered on the client.
    HttpClient.make({ baseURL: "/", routes: {}, onSuccess() {} });
    // @ts-expect-error Route names cannot shadow fluent methods.
    HttpClient.make({ baseURL: "/", routes: { onError: { path: "/" } } });
  }
});

test("fluent error handlers see the final failure and optional response once", async () => {
  const errors: [string, number | undefined][] = [];
  let attempts = 0;
  const api = HttpClient.make({
    baseURL: "https://example.org",
    routes: { load: { path: "/items", output: z.number() } },
    retry: fixed(0, { retries: 1 }),
    fetch: async () => {
      if (++attempts > 2) throw new Error("offline");
      return new Response("busy", { status: 503 });
    },
  })
    .onSuccess(() => { assert.fail("unexpected success"); })
    .onError((error, response) => { errors.push([error._tag, response?.status]); });
  assert.ok((await api.load()).isError());
  assert.ok((await api.load()).isError());
  assert.equal(attempts, 4);
  assert.deepEqual(errors, [["HttpStatus.ServiceUnavailableError", 503], ["HttpClient.FetchError", undefined]]);
});
