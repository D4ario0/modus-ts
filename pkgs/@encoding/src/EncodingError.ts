/**
 * Identify Base45, CSV, TOML, XML and YAML failures by their tags. Use
 * {@link isEncodingError} to distinguish codec failures from schema errors.
 *
 * @example
 * ```ts
 * import { Base45, isEncodingError } from "@modus.ts/encoding";
 *
 * const result = Base45.decode("!");
 * if (!result.ok && isEncodingError(result.error)) console.log(result.error._tag); // "Base45.DecodeError"
 * ```
 *
 * @module
 */
import { TaggedError } from "modus.ts/Result";

/**
 * The input was not valid base45, or decoded to invalid UTF-8 (`decodeStr`).
 *
 * @category errors
 */
export class Base45DecodeError extends /* @__PURE__ */ TaggedError("Base45.DecodeError")<{
  /** Position of the offending group in the input, when known. */
  position?: number;
  cause?: unknown;
  message: string;
}> {}

/**
 * A malformed record, record size violation or header mismatch encountered while reading CSV.
 * @category errors
 */
export class CsvError extends /* @__PURE__ */ TaggedError("Csv.CsvError")<{
  kind: "Options" | "Syntax" | "RecordSize" | "Header";
  /** One-based record number, counting headers and skipped blank lines. */
  record: number;
  /** One-based physical line where this record starts. */
  line: number;
  /** One-based field index for syntax errors only. */
  column?: number;
  message: string;
}> {}

/**
 * An invalid row or writer option passed to `Csv.stringify`. The original exception is available as `cause`.
 * @category errors
 */
export class CsvStringifyError extends /* @__PURE__ */ TaggedError("Csv.StringifyError")<{
  cause: unknown;
  message: string;
}> {}

/**
 * The input was not valid TOML. The message includes the line and column.
 *
 * @category errors
 */
export class TomlParseError extends /* @__PURE__ */ TaggedError("Toml.ParseError")<{
  cause: unknown;
  message: string;
}> {}

/**
 * XML input was malformed, exceeded a configured limit or contained invalid UTF-8.
 * Namespace-aware readers also report undeclared prefixes.
 *
 * @category errors
 */
export class XmlParseError extends /* @__PURE__ */ TaggedError("Xml.ParseError")<{
  message: string;
  /** 1-based line of the problem, when known. */
  line?: number;
  /** 1-based column of the problem, when known. */
  column?: number;
}> {}

/**
 * The tree cannot be written: an invalid name or character, or a construct the canonical writer
 * does not support (default namespaces, prefixed attributes).
 *
 * @category errors
 */
export class XmlWriteError extends /* @__PURE__ */ TaggedError("Xml.WriteError")<{ message: string }> {}

/**
 * The schema's structure could not be read, or is not something XML can be decoded into.
 * @category errors
 */
export class XmlShapeError extends /* @__PURE__ */ TaggedError("Xml.ShapeError")<{
  message: string;
  /** `"unavailable"`: the schema does not expose its structure (`Xml.decode` then reads it generically). */
  reason?: "unavailable";
}> {}

/**
 * The input was not valid YAML. `cause` holds the parser's error.
 *
 * @category errors
 */
export class YamlParseError extends /* @__PURE__ */ TaggedError("Yaml.ParseError")<{
  cause: unknown;
  message: string;
}> {}

/**
 * The value cannot be represented as YAML.
 *
 * @category errors
 */
export class YamlStringifyError extends /* @__PURE__ */ TaggedError("Yaml.StringifyError")<{
  cause: unknown;
  message: string;
}> {}

const constructors = [
  Base45DecodeError,
  CsvError,
  CsvStringifyError,
  TomlParseError,
  XmlParseError,
  XmlWriteError,
  XmlShapeError,
  YamlParseError,
  YamlStringifyError,
] as const;

/**
 * Errors defined by this package. External schema and dependency errors retain their own types.
 * @category types
 */
export type EncodingError = InstanceType<(typeof constructors)[number]>;

/**
 * Narrow an unknown value to a package error without inspecting its message.
 * @category inspection
 */
export const isEncodingError = (value: unknown): value is EncodingError =>
  constructors.some(ErrorClass => value instanceof ErrorClass);
