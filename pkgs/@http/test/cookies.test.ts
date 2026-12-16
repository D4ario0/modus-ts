import { assertError } from "modus.ts/testing";
import { test } from "node:test";
import assert from "node:assert/strict";
import { Cookies } from "@modus.ts/http";
import * as http from "@modus.ts/http";
import * as cookies from "@modus.ts/http/Cookies";

test("Cookies exports and request header parsing", () => {
  assert.equal(Cookies, http.Cookies);
  assert.equal(Cookies, cookies);
  assert.equal(Cookies.get(null, "theme"), undefined);
  assert.equal(Cookies.get("", "constructor"), undefined);
  assert.equal(Cookies.get("empty=", "empty"), "");
  const parsed = Cookies.parse(' id="a+b=="; broken; id=second; =bad; bad name=x; a=%ZZ; __proto__=ok');
  assert.equal(Object.getPrototypeOf(parsed), null);
  assert.deepEqual({ ...parsed }, { id: "a+b==", a: "%ZZ", ["__proto__"]: "ok" });
});

test("request cookies round-trip delimiters, percent signs and Unicode", () => {
  const fields = { name: "café; 100%=", empty: "" };
  const header = Cookies.stringify(fields).getOrThrow();
  assert.equal(header, "name=caf%C3%A9%3B%20100%25%3D; empty=");
  assert.deepEqual({ ...Cookies.parse(header) }, fields);
});

test("response cookies and deletion preserve scope", () => {
  const scope = { domain: "example.org", path: "/app", secure: true };
  const headers = new Headers();
  headers.append("Set-Cookie", Cookies.serialize("id", "a;b", {
    ...scope, maxAge: 60, httpOnly: true, sameSite: "none", partitioned: true,
  }).getOrThrow());
  headers.append("Set-Cookie", Cookies.remove("old", scope).getOrThrow());
  assert.deepEqual(headers.getSetCookie(), [
    "id=a%3Bb; Max-Age=60; Domain=example.org; Path=/app; HttpOnly; Secure; SameSite=None; Partitioned",
    "old=; Max-Age=0; Domain=example.org; Path=/app; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Secure",
  ]);
});

test("cookie failures identify the invalid field and preserve encoding errors", () => {
  const cases = [
    [Cookies.stringify({ "bad=name": "x" }), "InvalidCookieName"],
    [Cookies.serialize("", "x"), "InvalidCookieName"],
    [Cookies.serialize("id", "\ud800"), "InvalidCookieValue"],
    [Cookies.serialize("id", "x", { path: "/; HttpOnly" }), "InvalidCookiePath"],
    [Cookies.serialize("id", "x", { domain: "a.org\r\nX: bad" }), "InvalidCookieDomain"],
    [Cookies.serialize("id", "x", { maxAge: Infinity }), "CookieInfinityMaxAge"],
    [Cookies.serialize("id", "x", { maxAge: 0.5 }), "InvalidCookieMaxAge"],
    [Cookies.serialize("id", "x", { expires: new Date(NaN) }), "InvalidCookieExpires"],
    [Cookies.serialize("id", "x", { sameSite: "bad" as "lax" }), "InvalidCookieSameSite"],
  ] as const;
  for (const [result, tag] of cases) {
    assertError(result);
    assert.ok(Cookies.isCookiesError(result.error));
    assert.equal(result.error._tag, "CookiesError");
    assert.equal(result.error.message, tag);
    assert.equal(result.error.reason._tag, tag);
    if (tag === "InvalidCookieValue") assert.ok(result.error.reason.cause instanceof URIError);
  }
  assert.equal(Cookies.isCookiesError(new Error()), false);
});

test("Cookies.CookieJar delegates request-scoped operations with their original receiver", () => {
  assert.equal("CookieJar" in http, false);
  const adapter = {
    values: new Map([["theme", "light"]]),
    get(name: string) { return this.values.get(name); },
    set(name: string, value: string, options: Cookies.CookieSetOptions) {
      assert.equal(options.maxAge, 600);
      this.values.set(name, value);
    },
    delete(name: string, options: { path: string }) {
      assert.equal(options.path, "/app");
      this.values.delete(name);
    },
  };
  const jar: Cookies.CookieJar = Cookies.CookieJar.make(adapter);
  assert.equal(jar.get("theme"), "light");
  jar.set("theme", "dark", { path: "/app", maxAge: 600, httpOnly: true, secure: true, sameSite: "lax" });
  assert.equal(adapter.values.get("theme"), "dark");
  jar.delete("theme", { path: "/app" });
  assert.equal(jar.get("theme"), undefined);
});
