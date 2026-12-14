/**
 * JSON parsing and serialization that return a `Result` instead of throwing.
 *
 * - {@link parse} gives an `unknown` value, or a {@link JsonError} for malformed text.
 * - {@link decode} parses and validates in one step with any Standard Schema, so the result has
 *   the schema's type. {@link decodeAsync} does the same for schemas that validate asynchronously.
 * - {@link stringify} fails with a {@link JsonError} for values JSON cannot hold, such as
 *   circular references and bigints, instead of throwing.
 *
 * `Toml` and `Yaml` have the same `parse`, `decode` and `stringify` shape.
 *
 * @example
 * ```ts
 * import { Json, Result } from "modus-ts";
 * import * as z from "zod";
 *
 * const Config = z.object({ port: z.number().int() });
 *
 * Json.parse("{ nope");                         // Err(JsonError)
 * Json.decode(Config, '{"port":8080}');         // Ok({ port: 8080 })
 * Json.decode(Config, '{"port":"x"}');          // Err(SchemaError): valid JSON, wrong shape
 * Json.stringify({ port: 8080 });               // Ok('{"port":8080}')
 * ```
 *
 * @module
 */

import { Result, TaggedError } from "../internal/result.ts";
import * as Schema from "../Schema.ts";
import type { StandardSchemaV1 } from "../Schema.ts";

/**
 * Parsing or serializing JSON failed.
 *
 * @category errors
 */
export class JsonError extends TaggedError("Json.JsonError")<{
  /** The underlying exception. */
  cause: unknown;
  message: string;
}> {}

/**
 * Parse a JSON document.
 *
 * @param v - JSON text.
 * @returns `Ok` with the parsed value (`unknown`: validate it, for example with `Schema.parse`),
 *   or `Err` with a {@link JsonError}.
 * @example
 * ```ts
 * Json.parse("[1,2]").unwrap(); // [1, 2]
 * Json.parse("nope"); // Err(JsonError)
 * ```
 * @category decoding
 */
export const parse = (v: string): Result<unknown, JsonError> =>
  Result.try({
    try: () => JSON.parse(v) as unknown,
    catch: (cause) => new JsonError({ cause, message: "Invalid JSON" }),
  });

/**
 * Parse Json and validate it with any Standard Schema, in one step.
 *
 * @param schema - Any Standard Schema (Zod, Valibot, ArkType...).
 * @param v - Json text.
 * @returns `Ok` with the schema's output, or `Err` with a {@link JsonError} (not valid Json) or a
 *   `SchemaError` (value rejected). A schema that validates asynchronously is an
 *   `AsyncSchemaError`; use {@link decodeAsync} for it.
 * @example
 * ```ts
 * Json.decode(z.object({ port: z.number() }), '{"port":8080}').unwrap(); // { port: 8080 }
 * ```
 * @category decoding
 */
export const decode = <S extends StandardSchemaV1>(
  schema: S,
  v: string,
): Result<StandardSchemaV1.InferOutput<S>, JsonError | Schema.SchemaError | Schema.AsyncSchemaError> => {
  const value = parse(v);
  return value.isErr() ? Result.err(value.error) : Schema.parse(schema, value.value);
};

/**
 * {@link decode} for schemas that may validate asynchronously.
 *
 * @param schema - Any Standard Schema, sync or async.
 * @param v - Json text.
 * @example
 * ```ts
 * const r = await Json.decodeAsync(schema, text);
 * ```
 * @category decoding
 */
export const decodeAsync = async <S extends StandardSchemaV1>(
  schema: S,
  v: string,
): Promise<Result<StandardSchemaV1.InferOutput<S>, JsonError | Schema.SchemaError>> => {
  const value = parse(v);
  return value.isErr() ? Result.err(value.error) : Schema.parseAsync(schema, value.value);
};

/**
 * Serialize a value to JSON.
 *
 * @param v - The value. Standard `JSON.stringify` rules apply, including `toJSON`.
 * @returns `Ok` with the JSON text, or `Err` with a {@link JsonError} for cycles, `BigInt`, and
 *   values with no JSON form (`undefined`, functions, symbols), which `JSON.stringify` would
 *   otherwise turn into `undefined`.
 * @example
 * ```ts
 * Json.stringify({ a: [1, 2] }).unwrap(); // '{"a":[1,2]}'
 * Json.stringify(undefined); // Err(JsonError)
 * ```
 * @category encoding
 */
export const stringify = (v: unknown): Result<string, JsonError> =>
  Result.try({
    try: () => {
      const s = JSON.stringify(v) as string | undefined;
      if (s === undefined) throw new TypeError("Value is not JSON-serializable");
      return s;
    },
    catch: (cause) => new JsonError({ cause, message: "Cannot serialize to JSON" }),
  });
