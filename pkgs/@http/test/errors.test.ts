import assert from "node:assert/strict";
import { test } from "node:test";
import { HttpClient, HttpStatus, isHttpError, type HttpError } from "@modus.ts/http";
import * as Errors from "@modus.ts/http/HttpError";
import { JsonError } from "@modus.ts/encoding/Json";

test("shared HTTP errors preserve constructors, status tags and unread responses", () => {
  assert.equal(Errors.JsonError, JsonError);
  assert.equal(Errors.TimeoutError, HttpClient.TimeoutError);
  assert.equal(Errors.NotFoundError, HttpStatus.NotFoundError);
  const response = new Response("missing", { status: 404 });
  const value: unknown = HttpStatus.fromResponse(response);
  assert.ok(isHttpError(value));
  const error: HttpError = value;
  assert.equal(error._tag, "HttpStatus.NotFoundError");
  assert.equal(error.response, response);
  assert.equal(response.bodyUsed, false);
  assert.equal(isHttpError({ _tag: error._tag }), false);
  assert.equal(isHttpError(new JsonError({ message: "invalid", cause: null })), false);
});
