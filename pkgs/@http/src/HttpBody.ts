/**
 * One-shot readers for native `Request` and `Response` bodies. Each reader consumes the body,
 * so a body can be read once; read it again only from a clone.
 *
 * Failures to read become {@link ReadError}. Invalid JSON becomes a `JsonError`, and schema
 * issues become a `SchemaError`. Validator exceptions become a `ValidatorError`.
 *
 * @example
 * ```ts
 * import { HttpBody } from "@modus.ts/http";
 *
 * const res = await fetch("https://example.com/data.json");
 * const data = await HttpBody.json(res); // Result<unknown, ReadError | JsonError>
 * ```
 *
 * @module
 */
import { Result } from "modus.ts/Result";
import { JsonError, ReadError } from "./HttpError.ts";
export { JsonError, ReadError };
import * as Json from "@modus.ts/encoding/Json";
import type { StandardSchemaV1 } from "modus.ts/Schema";

const failure = (cause: unknown) => new ReadError({ cause, message: "Could not read HTTP body" });

/** Consume multipart or URL-encoded form fields, preserving repeated names. */
export const formData = (v: Request | Response) =>
  Result.try(() => v.formData(), failure);

/**
 * Consume the body as UTF-8 text, using the native Fetch decoding.
 *
 * @param v - The request or response whose body to read.
 * @returns `Ok` with the text, or `Err` with a {@link ReadError}.
 * @example
 * ```ts
 * const html = await HttpBody.text(res).then(r => r.getOrDefault(""));
 * ```
 * @category readers
 */
export const text = (v: Request | Response) =>
  Result.try(() => v.text(), failure);

/**
 * Consume the body as raw bytes.
 *
 * @param v - The request or response whose body to read.
 * @returns `Ok` with a `Uint8Array`, or `Err` with a {@link ReadError}.
 * @example
 * ```ts
 * const bytes = await HttpBody.bytes(res); // Result<Uint8Array, ReadError>
 * ```
 * @category readers
 */
export const bytes = (v: Request | Response) =>
  Result.try(async () => new Uint8Array(await v.arrayBuffer()), failure);

/**
 * Consume the body and parse it as JSON, without assuming a shape. Use {@link decode} to validate.
 *
 * @param v - The request or response whose body to read.
 * @returns `Ok` with the parsed value typed `unknown`, or `Err` with a {@link ReadError} or `JsonError`.
 * @example
 * ```ts
 * const value = await HttpBody.json(res); // Result<unknown, ReadError | JsonError>
 * ```
 * @category readers
 */
export const json = (v: Request | Response) =>
  text(v).flatMap(Json.parse);

/**
 * Consume the body, parse it as JSON, and validate it with a Standard Schema (Zod, Valibot,
 * and others). Asynchronous schemas are supported.
 *
 * @param schema - The Standard Schema that describes the expected value.
 * @param v - The request or response whose body to read.
 * @returns `Ok` with the validated value, or `Err` with a read, JSON or schema error.
 * @example
 * ```ts
 * const user = await HttpBody.decode(UserSchema, res);
 * ```
 * @category readers
 */
export const decode = <S extends StandardSchemaV1>(
  schema: S,
  v: Request | Response,
) => text(v).flatMap(body => Json.decodeAsync(schema, body));

/**
 * Read the body on demand as a stream of byte chunks. Stopping early (`break`, `return`) cancels
 * the underlying reader, so unread data is not downloaded further. A body that is absent
 * (`null`) yields no chunks.
 *
 * A read error is yielded as an `Err` and ends the stream.
 *
 * @param v - The request or response whose body to stream.
 * @returns An async generator of `Result<Uint8Array, ReadError>` chunks.
 * @example
 * ```ts
 * for await (const chunk of HttpBody.stream(res)) {
 *   if (chunk.isError()) break;
 *   process(chunk.value);
 * }
 * ```
 * @category readers
 */
export async function* stream(v: Request | Response): AsyncGenerator<Result<Uint8Array, ReadError>> {
  if (!v.body) return;
  const opened = Result.try(() => v.body!.getReader(), failure);
  if (opened.isError()) {
    yield Result.error(opened.error);
    return;
  }
  const reader = opened.value;
  let finished = false;
  try {
    while (true) {
      const chunk = await Result.try(() => reader.read(), failure);
      if (chunk.isError()) {
        finished = true;
        yield Result.error(chunk.error);
        return;
      }
      if (chunk.value.done) {
        finished = true;
        return;
      }
      yield Result.ok(chunk.value.value);
    }
  } finally {
    if (!finished) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
