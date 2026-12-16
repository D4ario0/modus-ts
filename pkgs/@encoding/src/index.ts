/**
 * Encode binary data and read, validate or write structured text.
 *
 * - {@link Base45} encodes text and bytes for QR alphanumeric mode and decodes them again.
 * - {@link Csv} reads and writes complete files or streams of string records.
 * - {@link Xml} parses trees, streams events, validates values and writes canonical XML.
 * - {@link Toml} parses and validates TOML configuration tables.
 * - {@link Yaml} parses, validates and prints YAML documents and streams.
 * - {@link isEncodingError} identifies failures from these formats.
 *
 * @example
 * ```ts
 * import { Csv } from "@modus.ts/encoding";
 *
 * const rows = Csv.parse("name,id\nAda,001", { headers: true });
 * if (rows.ok) console.log(rows.value); // [{ name: "Ada", id: "001" }]
 * else console.error(rows.error.message);
 * ```
 * @module
 */
/** Base45 for QR alphanumeric mode (RFC 9285). */
export * as Base45 from "./Base45.ts";
/** Comma-separated rows of strings. */
export * as Csv from "./Csv.ts";
/** Strict XML 1.0 reader (whole or chunked) and Canonical XML 1.0 writer. */
export * as Xml from "./Xml.ts";
/** TOML 1.1 parser. */
export * as Toml from "./Toml.ts";
/** YAML 1.2 configuration files and document streams. */
export * as Yaml from "./Yaml.ts";
export * from "./EncodingError.ts";
