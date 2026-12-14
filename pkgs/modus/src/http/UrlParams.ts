/**
 * Immutable operations on native `URLSearchParams` (query strings). Updates return a new
 * `URLSearchParams`; the input is never mutated.
 *
 * A key may appear several times. {@link toRecord} keeps every value as an array, and
 * {@link decode} validates that shape with a Standard Schema.
 *
 * @example
 * ```ts
 * import { UrlParams } from "modus-ts";
 *
 * const q = UrlParams.parse("?tag=a&tag=b&page=1");
 * UrlParams.get(q, "page"); // "1"
 * UrlParams.toRecord(q); // { tag: ["a", "b"], page: ["1"] }
 * UrlParams.set(q, { page: "2" }).toString(); // "tag=a&tag=b&page=2"
 * ```
 *
 * @module
 */
import * as Schema from "../Schema.ts";

/**
 * Keys to write into a query. A string sets one value. A list sets repeated keys, and an empty
 * list removes the key.
 *
 * @category types
 */
export type Fields = Readonly<Record<string, string | readonly string[]>>;

/**
 * Parse a query string. A leading `?` is accepted and ignored.
 *
 * @param v - The query string, with or without its leading `?`.
 * @returns A new `URLSearchParams`.
 * @example
 * ```ts
 * UrlParams.parse("?a=1&a=2").getAll("a"); // ["1", "2"]
 * ```
 * @category parsing
 */
export const parse = (v: string): URLSearchParams => new URLSearchParams(v);

/**
 * Read the first value for a key. Returns `undefined` only when the key is absent; an empty
 * value (`?k=`) is returned as `""`.
 *
 * @param v - The parameters to read.
 * @param key - The key to look up.
 * @returns The first value, or `undefined` if the key is missing.
 * @example
 * ```ts
 * UrlParams.get(UrlParams.parse("k="), "k"); // ""
 * UrlParams.get(UrlParams.parse(""), "k"); // undefined
 * ```
 * @category access
 */
export const get = (v: URLSearchParams, key: string): string | undefined =>
  v.get(key) ?? undefined;

/**
 * Replace the specified keys in a copy. Other entries keep their original order. A string value
 * sets one entry for the key. A list value replaces all entries for the key with one per item,
 * and an empty list removes the key.
 *
 * @param v - The parameters to start from.
 * @param fields - The keys to write.
 * @returns A new `URLSearchParams`.
 * @example
 * ```ts
 * UrlParams.set(UrlParams.parse("a=1&b=2"), { a: "9", c: ["x", "y"] }).toString();
 * // "a=9&b=2&c=x&c=y"
 * ```
 * @category edits
 */
export const set = (v: URLSearchParams, fields: Fields): URLSearchParams => {
  const out = new URLSearchParams(v);
  for (const [key, value] of Object.entries(fields)) {
    if (typeof value === "string") out.set(key, value);
    else {
      out.delete(key);
      for (const item of value) out.append(key, item);
    }
  }
  return out;
};

/**
 * Group every entry into an array per key, including keys that appear once. Keys are plain
 * (prototype-free) object properties.
 *
 * @param v - The parameters to group.
 * @returns A record from each key to all of its values, in order.
 * @example
 * ```ts
 * UrlParams.toRecord(UrlParams.parse("x=1&x=2&y=3")); // { x: ["1", "2"], y: ["3"] }
 * ```
 * @category access
 */
export const toRecord = (v: URLSearchParams): Record<string, string[]> => {
  const out: Record<string, string[]> = Object.create(null);
  for (const [key, value] of v) (out[key] ??= []).push(value);
  return out;
};

/**
 * Validate the grouped values from {@link toRecord} with a Standard Schema. The schema decides
 * coercion and duplicate handling, so a single-valued key is still an array here.
 *
 * @param schema - The Standard Schema describing the query.
 * @param v - The parameters to validate.
 * @returns The schema result: `Ok` with the validated value, or `Err` with a `SchemaError`.
 * @example
 * ```ts
 * const Query = z.object({ tag: z.array(z.string()).optional() });
 * UrlParams.decode(Query, UrlParams.parse("tag=a&tag=b")); // Ok({ tag: ["a", "b"] })
 * ```
 * @category validation
 */
export const decode = <S extends Schema.StandardSchemaV1>(schema: S, v: URLSearchParams) =>
  Schema.parse(schema, toRecord(v));
