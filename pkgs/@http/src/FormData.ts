/**
 * Build, inspect, update and validate native `FormData` without mutating the input.
 * Repeated fields retain their order and files remain `File` objects.
 *
 * @example
 * ```ts
 * import { FormData } from "@modus.ts/http";
 *
 * const form = FormData.fromRecord({ title: "Notes", tag: ["a", "b"] });
 * const next = FormData.append(form, "tag", "c");
 * FormData.getStrings(next, "tag"); // ["a", "b", "c"]
 * ```
 *
 * @module
 */
import * as Schema from "modus.ts/Schema";

/**
 * Native field values. FormData converts a plain Blob to a File.
 * @category types
 */
export type Field = string | Blob;
/**
 * Map field names to individual values or repeated values.
 * @category types
 */
export type Fields = Readonly<Record<string, Field | readonly Field[]>>;

/**
 * Build a native form. Arrays produce repeated fields and empty arrays add nothing.
 * @category construction
 */
export function fromRecord(fields: Fields): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    for (const item of Array.isArray(value) ? value : [value]) form.append(name, item);
  }
  return form;
}

/**
 * Group fields by name. Even a single value is an array, as in Url.UrlParams.toRecord.
 * @category conversion
 */
export function toRecord(form: FormData): Record<string, (string | File)[]> {
  const fields: Record<string, (string | File)[]> = Object.create(null);
  for (const [name, value] of form) (fields[name] ??= []).push(value);
  return fields;
}

/**
 * Return the first text field of this name, including an empty string, or `undefined` if absent.
 * @category inspection
 */
export const getString = (form: FormData, name: string): string | undefined =>
  form.getAll(name).find(value => typeof value === "string");

/**
 * Return all text values of this name in submission order.
 * @category inspection
 */
export const getStrings = (form: FormData, name: string): string[] =>
  form.getAll(name).filter(value => typeof value === "string");

/**
 * Return the first file of this name, including an empty file, or `undefined` if absent.
 * @category inspection
 */
export const getFile = (form: FormData, name: string): File | undefined =>
  form.getAll(name).find(value => typeof value !== "string");

/**
 * Return all files of this name in submission order.
 * @category inspection
 */
export const getFiles = (form: FormData, name: string): File[] =>
  form.getAll(name).filter(value => typeof value !== "string");

/**
 * Concatenate forms in order, retaining every occurrence of duplicate names.
 * @category updates
 */
export function merge(...forms: readonly FormData[]): FormData {
  const result = new FormData();
  for (const form of forms) {
    for (const [name, value] of form) result.append(name, value);
  }
  return result;
}

/**
 * Replace all occurrences at the first occurrence's position, or add a new field.
 * @category updates
 */
export function set(form: FormData, name: string, value: Field): FormData {
  const next = merge(form);
  next.set(name, value);
  return next;
}

/**
 * Add one more value at the end of a copy.
 * @category updates
 */
export function append(form: FormData, name: string, value: Field): FormData {
  const next = merge(form);
  next.append(name, value);
  return next;
}

/**
 * Remove every occurrence of the named field from a copy.
 * @category updates
 */
export function remove(form: FormData, name: string): FormData {
  const next = merge(form);
  next.delete(name);
  return next;
}

/**
 * Validate grouped fields with a synchronous Standard Schema.
 *
 * @returns The validated value, `SchemaError` for reported issues, `AsyncSchemaError`
 *   for a promise, or `ValidatorError` if validation throws.
 * @category validation
 */
export const decode = <S extends Schema.StandardSchemaV1>(schema: S, form: FormData) =>
  Schema.parse(schema, toRecord(form));

/**
 * Validate grouped fields with a synchronous or asynchronous Standard Schema.
 *
 * @returns The validated value, `SchemaError` for reported issues, or `ValidatorError` if validation throws or rejects.
 * @category validation
 */
export const decodeAsync = <S extends Schema.StandardSchemaV1>(schema: S, form: FormData) =>
  Schema.parseAsync(schema, toRecord(form));
