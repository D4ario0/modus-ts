import { test } from "vite-plus/test";
import assert from "node:assert/strict";
import { Base64, Hex, Json, Utf8 } from "modus.ts";

test("base64 roundtrip + padding", () => {
  assert.deepEqual(Base64.encode("hi?>"), "aGk/Pg==");
  const r = Base64.decodeStr("aGk/Pg==");
  assert.ok(r.isOk() && r.value === "hi?>");
});

test("base64 rejects garbage", () => {
  const r = Base64.decode("not base64!!");
  assert.ok(r.isError() && r.error._tag === "Base64.DecodeError");
});

test("Base64.decode requires padding and zero padding bits", () => {
  assert.deepEqual(Base64.decode("AQ==").getOrThrow(), Uint8Array.of(1));
  for (const text of ["AQ", "abc", "AR==", "AQ=", "A==="]) assert.ok(Base64.decode(text).isError(), text);
});

test("base64 non-utf8 bytes -> decodeStr errs", () => {
  const r = Base64.decodeStr(Base64.encode(new Uint8Array([0xff, 0xfe])));
  assert.ok(r.isError());
});

test("base64url: unpadded, url-safe alphabet", () => {
  assert.equal(Base64.encodeUrl("hi?>"), "aGk_Pg");
  const r = Base64.decodeStrUrl("aGk_Pg");
  assert.ok(r.isOk() && r.value === "hi?>");
  assert.ok(Base64.decodeUrl("aGk/Pg==").isError());
});

test("json", () => {
  assert.ok(Json.parse('{"a":1}').isOk());
  assert.ok(Json.parse("{").isError());
  assert.ok(Json.stringify(1n).isError());
  assert.ok(Json.stringify(undefined).isError());
  const cyc: any = {}; cyc.self = cyc;
  assert.ok(Json.stringify(cyc).isError());
});

test("hex", () => {
  assert.equal(Hex.encode("hi"), "6869");
  assert.deepEqual(Hex.decodeStr("6869").getOrThrow(), "hi");
  assert.ok(Hex.decode("DEADbeef").isOk());
  assert.ok(Hex.decode("abc").isError());
  assert.ok(Hex.decode("zz").isError());
  assert.equal(Hex.random(8).getOrThrow().length, 16);
  assert.equal(Hex.random(70_000).getOrThrow().length, 140_000);
  assert.equal(Hex.random(0).getOrThrow(), "");
  assert.ok(Hex.random(-1).isError());
});

test("utf8: encode, strict decode", () => {
  assert.deepEqual(Utf8.encode("hé😀"), new TextEncoder().encode("hé😀"));
  assert.equal(Utf8.decode(Utf8.encode("hé😀")).getOrThrow(), "hé😀");
  assert.equal(Utf8.decode(new Uint8Array()).getOrThrow(), "");
  const bad = Utf8.decode(new Uint8Array([0x61, 0xff]));
  assert.ok(bad.isError() && bad.error._tag === "Utf8.DecodeError");
  assert.ok(Utf8.decode(new Uint8Array([0xf0, 0x9f])).isError()); // truncated
});

test("base64/hex string helpers agree with Utf8 + the byte codec", () => {
  const bytes = Utf8.encode("hé");
  assert.equal(Base64.encode("hé"), Base64.encode(bytes));
  assert.equal(Base64.encode("hé"), "aMOp");
  assert.equal(Base64.decodeStr("aMOp").getOrThrow(), "hé");
  assert.ok(Base64.decodeStr(Base64.encode(new Uint8Array([0xff]))).isError());
});

test("plain encoders compose with fallible decoders using map", () => {
  const encoded: string = Base64.encode(Utf8.encode("hi"));
  assert.equal(Base64.decode(encoded).map(Hex.encode).getOrThrow(), "6869");
  assert.ok(Base64.decode("!").map(Hex.encode).isError());
});
