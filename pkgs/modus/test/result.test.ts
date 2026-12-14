import assert from "node:assert/strict";
import { test } from "node:test";
import * as root from "modus-ts";
import { Result, TaggedError, Panic, isPanic } from "modus-ts/result";

test("the Result subpath shares the root runtime", () => {
  assert.equal(Result, root.Result);
  assert.equal(TaggedError, root.TaggedError);
  assert.equal(Panic, root.Panic);
  assert.equal(isPanic, root.isPanic);
});

test("expected errors skip map while thrown callbacks panic", () => {
  const double = (n: Result<number, string>) => n.map(value => value * 2);
  assert.equal(double(Result.ok(3)).unwrapOr(0), 6);
  assert.equal(double(Result.err("missing")).unwrapOr(0), 0);
  const cause = new Error("bug");
  assert.throws(() => Result.ok(1).map(() => { throw cause; }),
    error => isPanic(error) && error.cause === cause);
});
