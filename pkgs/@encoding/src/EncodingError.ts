/**
 * Tagged errors for encoding, decoding and serialization.
 * The individual modules re-export these same constructors.
 *
 * @module
 */
import { TaggedError } from "modus.ts/Result";

/**
 * The input was not valid base45, or decoded to invalid UTF-8 (`decodeStr`).
 *
 * @category errors
 */
export class Base45DecodeError extends TaggedError("Base45.DecodeError")<{
  /** Position of the offending group in the input, when known. */
  position?: number;
  /** The underlying exception, for UTF-8 failures. */
  cause?: unknown;
  message: string;
}> {}

/**
 * The input was not valid base64 for the alphabet used, or decoded to invalid UTF-8
 * (`decodeStr`, `decodeStrUrl`).
 *
 * @category errors
 */
export class Base64DecodeError extends TaggedError("Base64.DecodeError")<{
  /** The underlying exception. */
  cause: unknown;
  message: string;
}> {}

/**
 * A malformed record, record size violation or header mismatch encountered while reading CSV.
 * @category errors
 */
export class CsvError extends TaggedError("Csv.CsvError")<{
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
export class CsvStringifyError extends TaggedError("Csv.StringifyError")<{
  cause: unknown;
  message: string;
}> {}

/**
 * The input was not valid hex, or decoded to invalid UTF-8 (`decodeStr`).
 *
 * @category errors
 */
export class HexDecodeError extends TaggedError("Hex.DecodeError")<{
  /** The underlying exception. */
  cause: unknown;
  message: string;
}> {}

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
 * The input was not valid TOML. The message includes the line and column.
 *
 * @category errors
 */
export class TomlParseError extends TaggedError("Toml.ParseError")<{
  cause: unknown;
  message: string;
}> {}

/**
 * The bytes were not valid UTF-8.
 *
 * @category errors
 */
export class Utf8DecodeError extends TaggedError("Utf8.DecodeError")<{
  /** The underlying exception. */
  cause: unknown;
  message: string;
}> {}

/**
 * The input is not well-formed XML (or has an undeclared namespace prefix).
 *
 * @category errors
 */
export class XmlParseError extends TaggedError("Xml.ParseError")<{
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
export class XmlWriteError extends TaggedError("Xml.WriteError")<{ message: string }> {}

/** The schema's structure could not be read, or is not something XML can be decoded into. */
export class XmlShapeError extends TaggedError("Xml.ShapeError")<{
  message: string;
  /** `"unavailable"`: the schema does not expose its structure (`Xml.decode` then reads it generically). */
  reason?: "unavailable";
}> {}

/**
 * The input was not valid YAML.
 *
 * @category errors
 */
export class YamlParseError extends TaggedError("Yaml.ParseError")<{
  /** The underlying parser error. */
  cause: unknown;
  message: string;
}> {}

/**
 * The value cannot be represented as YAML.
 *
 * @category errors
 */
export class YamlStringifyError extends TaggedError("Yaml.StringifyError")<{
  /** The underlying exception. */
  cause: unknown;
  message: string;
}> {}

const constructors = [
  Base45DecodeError,
  Base64DecodeError,
  CsvError,
  CsvStringifyError,
  HexDecodeError,
  JsonError,
  TomlParseError,
  Utf8DecodeError,
  XmlParseError,
  XmlWriteError,
  XmlShapeError,
  YamlParseError,
  YamlStringifyError,
] as const;

/** Errors defined by this package. External schema and dependency errors retain their own types. */
export type EncodingError = InstanceType<(typeof constructors)[number]>;

/** Narrow an unknown value to a package error without inspecting its message. */
export const isEncodingError = (value: unknown): value is EncodingError =>
  constructors.some(ErrorClass => value instanceof ErrorClass);
