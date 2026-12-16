import { assertOk, assertError, unwrapError } from "modus.ts/testing";
import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { Base64, Hex, Json, Utf8 } from "modus.ts";

test("base64 roundtrip + padding", () => {
  assert.deepEqual(Base64.encode("hi?>"), "aGk/Pg==");
  const r = Base64.decodeStr("aGk/Pg==");
  assertOk(r, "hi?>");
});

test("base64 rejects garbage", () => {
  const r = Base64.decode("not base64!!");
  assert.equal(unwrapError(r)._tag, "Base64.DecodeError");
});

test("Base64.decode requires padding and zero padding bits", () => {
  assert.deepEqual(Base64.decode("AQ==").getOrThrow(), Uint8Array.of(1));
  for (const text of ["AQ", "abc", "AR==", "AQ=", "A==="]) assertError(Base64.decode(text));
});

test("base64 non-utf8 bytes -> decodeStr errs", () => {
  const r = Base64.decodeStr(Base64.encode(new Uint8Array([0xff, 0xfe])));
  assertError(r);
});

test("base64url: unpadded, url-safe alphabet", () => {
  assert.equal(Base64.encodeUrl("hi?>"), "aGk_Pg");
  const r = Base64.decodeStrUrl("aGk_Pg");
  assertOk(r, "hi?>");
  assertError(Base64.decodeUrl("aGk/Pg=="));
});

test("json", () => {
  assertOk(Json.parse('{"a":1}'));
  assertError(Json.parse("{"));
  assertError(Json.stringify(1n));
  assertError(Json.stringify(undefined));
  const cyc: any = {}; cyc.self = cyc;
  assertError(Json.stringify(cyc));
});

test("hex", () => {
  assert.equal(Hex.encode("hi"), "6869");
  assert.deepEqual(Hex.decodeStr("6869").getOrThrow(), "hi");
  assertOk(Hex.decode("DEADbeef"));
  assertError(Hex.decode("abc"));
  assertError(Hex.decode("zz"));
  assert.equal(Hex.random(8).getOrThrow().length, 16);
  assert.equal(Hex.random(70_000).getOrThrow().length, 140_000);
  assert.equal(Hex.random(0).getOrThrow(), "");
  assertError(Hex.random(-1));
});

test("utf8: encode, strict decode", () => {
  assert.deepEqual(Utf8.encode("hé😀"), new TextEncoder().encode("hé😀"));
  assert.equal(Utf8.decode(Utf8.encode("hé😀")).getOrThrow(), "hé😀");
  assert.equal(Utf8.decode(new Uint8Array()).getOrThrow(), "");
  const bad = Utf8.decode(new Uint8Array([0x61, 0xff]));
  assert.equal(unwrapError(bad)._tag, "Utf8.DecodeError");
  assertError(Utf8.decode(new Uint8Array([0xf0, 0x9f]))); // truncated
});

test("base64/hex string helpers agree with Utf8 + the byte codec", () => {
  const bytes = Utf8.encode("hé");
  assert.equal(Base64.encode("hé"), Base64.encode(bytes));
  assert.equal(Base64.encode("hé"), "aMOp");
  assert.equal(Base64.decodeStr("aMOp").getOrThrow(), "hé");
  assertError(Base64.decodeStr(Base64.encode(new Uint8Array([0xff]))));
});

test("plain encoders compose with fallible decoders using map", () => {
  const encoded: string = Base64.encode(Utf8.encode("hi"));
  assert.equal(Base64.decode(encoded).map(Hex.encode).getOrThrow(), "6869");
  assertError(Base64.decode("!").map(Hex.encode));
});

test("canonical base64url accepts only the encoder's exact output", () => {
  for (const text of ["", "YQ", "YWI", "-_8", "YWJj"])
    assert.equal(Base64.encodeUrl(Base64.decodeUrlCanonical(text).getOrThrow()), text);
  for (const text of ["YQ==", "Y Q", "YR", "YWJ", "+/8", "A"])
    assert.equal(Base64.decodeUrlCanonical(text).ok, false, text);
  assert.equal(Base64.decodeUrl("YQ==").ok, true);
});
