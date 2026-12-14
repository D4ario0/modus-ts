/**
 * YAML parsing and serialization as `Result`s, over the `yaml` package.
 *
 * `yaml` is an optional peer dependency, so this module is imported by subpath and is not part
 * of the root export: `import * as Yaml from "modus.ts/encoding/Yaml"`.
 *
 * @example
 * ```ts
 * import * as Yaml from "modus.ts/encoding/Yaml";
 *
 * Yaml.parse("a: 1\nb: [x, y]").unwrap(); // { a: 1, b: ["x", "y"] }
 * Yaml.stringify({ a: [1, 2] }).unwrap(); // "a:\n  - 1\n  - 2\n"
 * ```
 *
 * @module
 */

import * as YAML from "yaml";
import { Result, TaggedError } from "../internal/result.ts";
import * as Schema from "../Schema.ts";
import type { StandardSchemaV1 } from "../Schema.ts";

/**
 * The input was not valid YAML. The message includes the line and column.
 *
 * @category errors
 */
export class ParseError extends TaggedError("Yaml.ParseError")<{
  /** The underlying `yaml` error. */
  cause: unknown;
  message: string;
}> {}

/**
 * The value cannot be represented as YAML.
 *
 * @category errors
 */
export class StringifyError extends TaggedError("Yaml.StringifyError")<{
  /** The underlying exception. */
  cause: unknown;
  message: string;
}> {}

const toParseError = (cause: unknown) =>
  new ParseError({ cause, message: cause instanceof Error ? cause.message : "Invalid YAML" });

/**
 * Parse a single YAML document. Empty input parses to `null`.
 *
 * @param v - YAML text. Multi-document input is an error; use {@link parseAll}.
 * @returns `Ok` with the parsed value, or `Err` with a {@link ParseError}.
 * @example
 * ```ts
 * Yaml.parse("a: 1").unwrap(); // { a: 1 }
 * Yaml.parse("a: [1,"); // Err(ParseError)
 * ```
 * @category decoding
 */
export const parse = (v: string): Result<unknown, ParseError> =>
  Result.try({ try: () => YAML.parse(v) as unknown, catch: toParseError });

/**
 * Parse every document in a YAML stream (`---` separated).
 *
 * @param v - YAML text with any number of documents.
 * @returns `Ok` with one value per document, or `Err` with a {@link ParseError} for the first
 *   document that has an error.
 * @example
 * ```ts
 * Yaml.parseAll("a: 1\n---\nb: 2").unwrap(); // [{ a: 1 }, { b: 2 }]
 * ```
 * @category decoding
 */
export const parseAll = (v: string): Result<Array<unknown>, ParseError> =>
  Result.try({
    try: () =>
      YAML.parseAllDocuments(v).map((doc) => {
        const [first] = doc.errors;
        if (first) throw first;
        return doc.toJS() as unknown;
      }),
    catch: toParseError,
  });

/**
 * Parse YAML and validate it with any Standard Schema, in one step. YAML already carries types
 * (numbers, booleans, dates as written, lists, mappings), so unlike XML there is no mapping to
 * configure: the parsed value goes straight to the schema.
 *
 * @param schema - Any Standard Schema (Zod, Valibot, ArkType...).
 * @param v - YAML text with a single document.
 * @returns `Ok` with the schema's output, or `Err` with a {@link ParseError} (not valid YAML, or
 *   more than one document) or a `SchemaError` (value rejected). A schema that validates
 *   asynchronously is an `AsyncSchemaError`; use {@link decodeAsync} for it.
 * @example
 * ```ts
 * const Config = z.object({ port: z.number(), hosts: z.array(z.string()) });
 * Yaml.decode(Config, "port: 8080\nhosts: [a, b]").unwrap(); // { port: 8080, hosts: ["a", "b"] }
 * Yaml.decode(Config, "port: high"); // Err(SchemaError): "port: Invalid input…"
 * ```
 * @category decoding
 */
export const decode = <S extends StandardSchemaV1>(
  schema: S,
  v: string,
): Result<StandardSchemaV1.InferOutput<S>, ParseError | Schema.SchemaError | Schema.AsyncSchemaError> => {
  const value = parse(v);
  return value.isErr() ? Result.err(value.error) : Schema.parse(schema, value.value);
};

/**
 * {@link decode} for schemas that may validate asynchronously.
 *
 * @param schema - Any Standard Schema, sync or async.
 * @param v - YAML text with a single document.
 * @example
 * ```ts
 * const r = await Yaml.decodeAsync(UniqueNames, text);
 * ```
 * @category decoding
 */
export const decodeAsync = async <S extends StandardSchemaV1>(
  schema: S,
  v: string,
): Promise<Result<StandardSchemaV1.InferOutput<S>, ParseError | Schema.SchemaError>> => {
  const value = parse(v);
  return value.isErr() ? Result.err(value.error) : Schema.parseAsync(schema, value.value);
};

/**
 * Parse a multi-document YAML stream and validate every document against one schema.
 *
 * @param schema - Any Standard Schema, applied to each document.
 * @param v - YAML text with any number of documents.
 * @returns `Ok` with one output per document, or `Err` for the first YAML error, or the first
 *   document the schema rejects (a `SchemaError`).
 * @example
 * ```ts
 * Yaml.decodeAll(z.object({ n: z.number() }), "n: 1\n---\nn: 2").unwrap(); // [{ n: 1 }, { n: 2 }]
 * ```
 * @category decoding
 */
export const decodeAll = <S extends StandardSchemaV1>(
  schema: S,
  v: string,
): Result<Array<StandardSchemaV1.InferOutput<S>>, ParseError | Schema.SchemaError | Schema.AsyncSchemaError> => {
  const docs = parseAll(v);
  if (docs.isErr()) return Result.err(docs.error);
  const out: Array<StandardSchemaV1.InferOutput<S>> = [];
  for (const doc of docs.value) {
    const r = Schema.parse(schema, doc);
    if (r.isErr()) return Result.err(r.error);
    out.push(r.value);
  }
  return Result.ok(out);
};

/**
 * Serialize a value to YAML.
 *
 * @param v - The value to serialize.
 * @param options - `indent`: spaces per level (default 2).
 * @returns `Ok` with the YAML text (ending in a newline), or `Err` with a {@link StringifyError}.
 * @example
 * ```ts
 * Yaml.stringify({ a: [1, 2] }).unwrap(); // "a:\n  - 1\n  - 2\n"
 * ```
 * @category encoding
 */
export const stringify = (
  v: unknown,
  options?: { readonly indent?: number },
): Result<string, StringifyError> =>
  Result.try({
    try: () => YAML.stringify(v, options),
    catch: (cause) => new StringifyError({ cause, message: "Cannot serialize to YAML" }),
  });
