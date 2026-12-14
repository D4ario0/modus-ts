/**
 * Validate unknown input with any [Standard Schema](https://standardschema.dev) (Zod, Valibot,
 * ArkType, ...) and get a `Result` instead of an exception. This library depends on none of them:
 * the schema is matched structurally.
 *
 * @example
 * ```ts
 * import { Result, Schema } from "modus-ts";
 * import * as z from "zod";
 *
 * const Port = z.number().int().min(1).max(65535);
 *
 * Schema.parse(Port, 8080).unwrap(); // 8080
 * Schema.parse(Port, "x"); // Err(SchemaError) with the schema's issues
 *
 * const config = (raw: unknown) =>
 *   Result.gen(function* () {
 *     const port = yield* Schema.parse(Port, raw);
 *     return Result.ok({ port });
 *   });
 * ```
 *
 * @module
 */

import { guard, guardAsync } from "./internal/guard.ts";
import { Result, TaggedError } from "./internal/result.ts";
import type { StandardSchemaV1 } from "./internal/result.ts";

/**
 * The [Standard Schema](https://standardschema.dev) interface that {@link parse} and
 * {@link parseAsync} accept. Zod, Valibot, ArkType and others implement it. Use it to type your
 * own functions over any schema library, with `Schema.StandardSchemaV1.InferOutput<S>` for the
 * output type.
 *
 * @example
 * ```ts
 * const validate = <S extends Schema.StandardSchemaV1>(s: S, v: unknown) => Schema.parse(s, v);
 * ```
 *
 * @category model
 */
export type { StandardSchemaV1 };

/**
 * Validation failed.
 *
 * `message` joins the issues as `path: message; path: message`. `issues` carries the Standard
 * Schema issues untouched, for programmatic handling.
 *
 * @category errors
 */
export class SchemaError extends TaggedError("SchemaError")<{
  /** The schema library's issues, as reported. */
  issues: ReadonlyArray<StandardSchemaV1.Issue>;
  message: string;
}> {}

/**
 * A schema validates asynchronously (for example Zod with an async `refine`) but the synchronous
 * {@link parse} was used. Use {@link parseAsync}.
 *
 * @category errors
 */
export class AsyncSchemaError extends TaggedError("AsyncSchemaError")<{
  message: string;
}> {}

const formatPath = (path: StandardSchemaV1.Issue["path"]): string =>
  path && path.length > 0
    ? path.map((p) => String(typeof p === "object" ? p.key : p)).join(".") + ": "
    : "";

const toError = (issues: ReadonlyArray<StandardSchemaV1.Issue>) =>
  new SchemaError({
    issues,
    message: issues.map((i) => formatPath(i.path) + i.message).join("; "),
  });

const toResult = <Output>(
  r: StandardSchemaV1.Result<Output>,
): Result<Output, SchemaError> => (r.issues ? Result.err(toError(r.issues)) : Result.ok(r.value));

/**
 * Validate `input` against a schema, synchronously.
 *
 * A schema whose `validate` throws instead of reporting issues is a defect in that schema: the
 * throw becomes a `Panic` (see `isPanic`), not an `Err`.
 *
 * @param schema - Any Standard Schema.
 * @param input - The unknown value to validate.
 * @returns `Ok` with the schema's output type, `Err` with a {@link SchemaError} if validation
 *   fails, or `Err` with an {@link AsyncSchemaError} if the schema is async.
 * @example
 * ```ts
 * import * as v from "valibot";
 *
 * Schema.parse(v.object({ n: v.number() }), { n: 1 }).unwrap(); // { n: 1 }
 * Schema.parse(v.object({ n: v.number() }), { n: "x" }); // Err(SchemaError): "n: Invalid type…"
 * ```
 * @category parsing
 */
export const parse = <S extends StandardSchemaV1>(
  schema: S,
  input: unknown,
): Result<StandardSchemaV1.InferOutput<S>, SchemaError | AsyncSchemaError> => {
  const r = guard("Schema validate", () => schema["~standard"].validate(input));
  if (r instanceof Promise) {
    r.catch(() => {}); // the promise is discarded; do not let its rejection go unhandled
    return Result.err(
      new AsyncSchemaError({ message: "Schema validates asynchronously; use Schema.parseAsync" }),
    );
  }
  return toResult(r);
};

/**
 * Validate `input` against a schema that may be asynchronous. Works for sync schemas too.
 *
 * @param schema - Any Standard Schema.
 * @param input - The unknown value to validate.
 * @returns A promise of `Ok` with the output, or `Err` with a {@link SchemaError}. A schema that
 *   throws or rejects is a defect: the promise rejects with a `Panic`.
 * @example
 * ```ts
 * const Unique = z.string().refine(async (s) => !(await exists(s)));
 * const r = await Schema.parseAsync(Unique, "alice");
 * ```
 * @category parsing
 */
export const parseAsync = async <S extends StandardSchemaV1>(
  schema: S,
  input: unknown,
): Promise<Result<StandardSchemaV1.InferOutput<S>, SchemaError>> =>
  toResult(await guardAsync("Schema validate", () => schema["~standard"].validate(input)));
