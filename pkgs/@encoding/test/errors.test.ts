import assert from "node:assert/strict";
import { test } from "node:test";
import { Base64, Xml, Yaml, isEncodingError, type EncodingError } from "@modus.ts/encoding";
import * as Errors from "@modus.ts/encoding/EncodingError";

test("shared codec errors retain their constructors and tags", () => {
  assert.equal(Errors.Base64DecodeError, Base64.DecodeError);
  assert.equal(Errors.XmlParseError, Xml.ParseError);
  assert.equal(Errors.YamlParseError, Yaml.ParseError);
  const result = Xml.parse("<open>");
  assert.ok(result.isError());
  const value: unknown = result.error;
  assert.ok(isEncodingError(value));
  const error: EncodingError = value;
  assert.equal(error._tag, "Xml.ParseError");
  assert.ok(error instanceof Errors.XmlParseError);
  assert.equal(isEncodingError({ _tag: error._tag }), false);
  assert.equal(isEncodingError(new Error()), false);
});
