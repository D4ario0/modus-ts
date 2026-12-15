/**
 * MIME constants and parsing for a single Content-Type header.
 * Pass a native Headers.get result directly to the predicates.
 *
 * @example
 * ```ts
 * import { MediaType } from "@modus.ts/http";
 *
 * MediaType.isJson("application/problem+json"); // true
 * MediaType.isXml("image/svg+xml"); // true
 * const type = MediaType.parse("text/csv; charset=utf-8").getOrThrow();
 * type.parameters.charset; // "utf-8"
 * ```
 *
 * @module
 */
import { Result } from "modus.ts/Result";
import * as Str from "modus.ts/Str";
import { MediaTypeParseError as ParseError } from "./HttpError.ts";
export { ParseError };

export const json = "application/json";
export const problemJson = "application/problem+json";
export const xml = "application/xml";
export const yaml = "application/yaml";
export const html = "text/html";
export const text = "text/plain";
export const csv = "text/csv";
export const css = "text/css";
export const javascript = "text/javascript";
export const eventStream = "text/event-stream";
export const formUrlEncoded = "application/x-www-form-urlencoded";
export const multipartFormData = "multipart/form-data";
export const binary = "application/octet-stream";
export const pdf = "application/pdf";
export const zip = "application/zip";
export const svg = "image/svg+xml";
export const png = "image/png";
export const jpeg = "image/jpeg";
export const webp = "image/webp";

/** Type, subtype and parameter names are lowercase. Parameter values preserve case. */
export interface Parsed {
  readonly type: string;
  readonly subtype: string;
  /** The type/subtype without parameters. */
  readonly essence: string;
  readonly parameters: Readonly<Record<string, string | undefined>>;
}

const invalid = () => Result.error(new ParseError({ message: "Invalid Content-Type header" }));

/**
 * Parse one concrete media type. Quoted values may contain semicolons and
 * escaped characters. The first occurrence of each parameter wins.
 */
export function parse(value: string | null | undefined): Result<Parsed, ParseError> {
  if (!value) return invalid();
  const head = /^[ \t]*([!#$%&'*+.^_`|~0-9A-Za-z-]+)\/([!#$%&'*+.^_`|~0-9A-Za-z-]+)[ \t]*/.exec(value);
  if (!head || head[1] === "*" || head[2] === "*") return invalid();
  const type = Str.toLowerCase(head[1]);
  const subtype = Str.toLowerCase(head[2]);
  const essence = `${type}/${subtype}`;

  const parameters: Record<string, string> = Object.create(null);
  // Sticky matching keeps quoted delimiters inside their parameter.
  const field = /;[ \t]*([!#$%&'*+.^_`|~0-9a-zA-Z-]+)=(?:([!#$%&'*+.^_`|~0-9a-zA-Z-]+)|"((?:[\t !#-\[\]-~\x80-\xff]|\\[\t -~\x80-\xff])*)")[ \t]*/y;
  field.lastIndex = head[0].length;
  while (field.lastIndex < value.length) {
    const match = field.exec(value);
    if (!match) return invalid();
    const name = Str.toLowerCase(match[1]);
    parameters[name] ??= match[2] ?? Str.replace(match[3], /\\(.)/g, "$1");
  }
  return Result.ok({ type, subtype, essence, parameters });
}

/** Recognize application/json and structured +json types, including problem details. */
export function isJson(value: string | null | undefined): boolean {
  const result = parse(value);
  return result.isOk() && (result.value.essence === json ||
    (result.value.subtype.length > 5 && Str.endsWith(result.value.subtype, "+json")));
}

/** Recognize application/xml, text/xml and structured +xml types such as SVG. */
export function isXml(value: string | null | undefined): boolean {
  const result = parse(value);
  return result.isOk() && (result.value.essence === xml || result.value.essence === "text/xml" ||
    (result.value.subtype.length > 4 && Str.endsWith(result.value.subtype, "+xml")));
}
