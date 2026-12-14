/**
 * Read and write CSV (RFC 4180 style). Every cell is a `string`. Nothing is converted to a number
 * or a date, so an identifier such as `001` keeps its leading zeros. Convert fields with a schema or
 * `Num.parse` after reading.
 *
 * There are two ways in, and both stop at the first error:
 *
 * | You have | Read with | Write with |
 * |---|---|---|
 * | A whole string | {@link parse} | {@link stringify} |
 * | Chunks of text | {@link decodeString} | {@link encodeString} |
 * | Chunks of UTF-8 bytes (a file or response body) | {@link decode} | {@link encode} |
 *
 * Pass `headers: true` to read each row as an object keyed by the first row. To write objects,
 * give `columns`, which also fixes the column order. A malformed file is a {@link CsvError} with
 * the record, line and column. A record longer than `maxRecordSize` (1 MiB by default) is also an
 * error, so a missing closing quote cannot swallow the rest of a large file.
 *
 * Writing a non-string cell, or an object row without `columns`, is a {@link StringifyError} from
 * {@link stringify}.
 *
 * @example
 * ```ts
 * import { Csv, Result } from "modus-ts";
 *
 * const output = Result.gen(function* () {
 *   const rows = yield* Csv.parse('name,id,role\n"Lee, Jo",001,admin', { headers: true });
 *   // [{ name: "Lee, Jo", id: "001", role: "admin" }]
 *   const text = yield* Csv.stringify(rows, { columns: ["name", "id"], headers: true });
 *   return Result.ok(text);
 * });
 *
 * if (output.isOk()) console.log(output.value); // 'name,id\r\n"Lee, Jo",001'
 * ```
 * @module
 */

import { Result, TaggedError } from "../internal/result.ts";
import type { Source } from "../stream/AsyncIter.ts";
import * as TextStream from "../stream/TextStream.ts";

/**
 * A positional CSV record. Cells retain whitespace, leading zeros and quoted line breaks.
 * @category model
 */
export type Row = readonly string[];
type Fields = Record<string, string>;
type Input = Row | Readonly<Record<string, string | undefined>>;
type Output<H extends boolean> = H extends true ? Fields : string[];

/**
 * Shared settings for {@link parse}, {@link decodeString} and {@link decode}.
 * @category options
 */
export interface DecodeOptions<H extends boolean = boolean> {
  /** One UTF-16 code unit except a double quote, CR or LF. Defaults to a comma. */
  readonly delimiter?: string;
  /** Use the first retained row as unique object keys and require matching widths. Defaults to false. */
  readonly headers?: H;
  /** Skip blank lines. By default each yields one empty cell. Quoted empty cells are always kept. */
  readonly ignoreEmptyLines?: boolean;
  /** Maximum UTF-16 code units per record, including quotes and delimiters but excluding
   * the record separator. Defaults to 1,048,576. Use `Infinity` to disable the limit. */
  readonly maxRecordSize?: number;
}

/**
 * Shared settings for {@link stringify}, {@link encodeString} and {@link encode}.
 * @category options
 */
export interface EncodeOptions {
  /** One UTF-16 code unit except a double quote, CR or LF. Defaults to a comma. */
  readonly delimiter?: string;
  /** Record separator. Defaults to CRLF (`\r\n`). */
  readonly newline?: "\n" | "\r\n";
  /** Required for object rows. Keys set output order. Missing or `undefined` values become empty cells. */
  readonly columns?: readonly string[];
  /** Write `columns` first, even for empty input. Requires `columns`. Defaults to false. */
  readonly headers?: boolean;
}

/**
 * A malformed record, record size violation or header mismatch encountered while reading CSV.
 * @category errors
 */
export class CsvError extends TaggedError("Csv.CsvError")<{
  kind: "Syntax" | "RecordSize" | "Header";
  /** One-based record number, counting headers and skipped blank lines. */
  record: number;
  /** One-based physical line where this record starts. */
  line: number;
  /** One-based field index for syntax errors only. */
  column?: number;
  message: string;
}> {}

/**
 * Narrow an unknown error to {@link CsvError}, for example when handling UTF-8 and CSV errors together.
 *
 * @example
 * ```ts
 * const failed = Csv.parse("a,b\n\"unterminated");
 * if (failed.isErr() && Csv.isCsvError(failed.error)) console.log(failed.error.line);
 * ```
 * @category guards
 */
export const isCsvError = (value: unknown): value is CsvError => value instanceof CsvError;

/**
 * An invalid row or writer option passed to {@link stringify}. The original exception is available as `cause`.
 * @category errors
 */
export class StringifyError extends TaggedError("Csv.StringifyError")<{
  cause: unknown;
  message: string;
}> {}

function separator(delimiter = ",") {
  if (delimiter.length !== 1 || /["\r\n]/.test(delimiter)) {
    throw new TypeError("Expected a single delimiter other than a quote or line break");
  }
  return delimiter;
}

function parser<H extends boolean>(options: DecodeOptions<H>, stripBom: boolean) {
  const delimiter = separator(options.delimiter);
  const limit = options.maxRecordSize ?? 1048576;
  if (limit !== Infinity && (!Number.isSafeInteger(limit) || limit < 1)) {
    throw new RangeError("maxRecordSize must be a positive integer or Infinity");
  }
  let keys: string[] | undefined;
  let row: string[] = [];
  let cell = "";
  let state: "plain" | "quoted" | "closing" = "plain";
  let size = 0;
  let record = 1;
  let line = 1;
  let start = 1;
  let previousCR = false;

  function fail(kind: CsvError["kind"], reason: string): never {
    const column = kind === "Syntax" ? row.length + 1 : undefined;
    const position = column ? `row ${record}, field ${column}` : `row ${record}`;
    throw new CsvError({ kind, record, line: start, column, message: `${reason} at ${position}` });
  }

  function finish() {
    let value: Fields | string[] | undefined;
    if (size || !options.ignoreEmptyLines) {
      row.push(cell);
      if (!options.headers) value = row;
      else if (!keys) {
        if (new Set(row).size !== row.length) fail("Header", "Duplicate column name");
        keys = row;
      } else {
        if (keys.length !== row.length) fail("Header", "Column count differs from header");
        value = Object.fromEntries(keys.map((key, i) => [key, row[i]]));
      }
    }
    record++;
    start = line;
    row = [];
    cell = "";
    size = 0;
    state = "plain";
    if (value) return value as Output<H>;
  }

  // A closing quote or CR may be the first half of an escape or CRLF across chunks.
  return function* feed(chunk?: string) {
    if (chunk === undefined) {
      if (state === "quoted") fail("Syntax", "Unterminated quoted field");
      if (size) {
        const last = finish();
        if (last) yield last;
      }
      return;
    }
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i];
      if (stripBom) {
        stripBom = false;
        if (c === "\uFEFF") continue;
      }
      const crlf = previousCR && c === "\n";
      previousCR = c === "\r";
      if (c === "\r" || c === "\n") {
        if (!crlf) line++;
        if (state !== "quoted") {
          if (!crlf) {
            const item = finish();
            if (item) yield item;
          }
          continue;
        }
      }
      if (++size > limit) fail("RecordSize", "Record exceeds maxRecordSize");
      if (state === "quoted") {
        if (c === '"') state = "closing";
        else cell += c;
      } else if (c === delimiter) {
        row.push(cell);
        cell = "";
        state = "plain";
      } else if (c === '"') {
        if (state === "closing") cell += '"';
        else if (cell) fail("Syntax", "Unexpected quote");
        state = "quoted";
      } else {
        if (state === "closing") fail("Syntax", "Unexpected text after closing quote");
        cell += c;
      }
    }
  };
}

/**
 * Read a complete CSV document. Empty input yields an empty array. A leading BOM is ignored.
 *
 * @param text - CSV with CRLF, LF or CR separators. Escape a quote inside a quoted cell by doubling it.
 * @param options - See {@link DecodeOptions}.
 * @returns Rows of strings, objects with `headers: true`, or the first {@link CsvError}.
 * @throws TypeError for an invalid delimiter or RangeError for an invalid record limit.
 * @example
 * ```ts
 * Csv.parse('"Lee, Jo",001').unwrap(); // [["Lee, Jo", "001"]]
 * Csv.parse("id;name\n001;Jo", { delimiter: ";", headers: true }).unwrap(); // [{ id: "001", name: "Jo" }]
 * ```
 * @category decoding
 */
export function parse<H extends boolean = false>(text: string, options: DecodeOptions<H> = {}): Result<Output<H>[], CsvError> {
  const feed = parser(options, true);
  try {
    const rows: Output<H>[] = [];
    for (const item of feed(text)) rows.push(item);
    for (const item of feed()) rows.push(item);
    return Result.ok(rows);
  } catch (error) {
    if (isCsvError(error)) return Result.err(error);
    throw error;
  }
}

async function* records<H extends boolean, E>(
  chunks: Source<string | Result<string, E>>, options: DecodeOptions<H>, stripBom: boolean,
): AsyncGenerator<Result<Output<H>, CsvError | E>> {
  const feed = parser(options, stripBom);
  try {
    for await (const chunk of chunks) {
      if (typeof chunk !== "string" && chunk.isErr()) return yield Result.err(chunk.error);
      for (const item of feed(typeof chunk === "string" ? chunk : chunk.value)) yield Result.ok(item);
    }
    for (const item of feed()) yield Result.ok(item);
  } catch (error) {
    if (!isCsvError(error)) throw error;
    yield Result.err(error);
  }
}

/**
 * Read CSV incrementally, preserving quoted fields and escapes across chunk boundaries.
 *
 * @param chunks - A synchronous or asynchronous iterable of text chunks.
 * @param options - See {@link DecodeOptions}.
 * @returns An async generator yielding one `Ok` per record. It stops after the first `Err(CsvError)`.
 * @throws Invalid options throw on first iteration, as in {@link parse}.
 * @example
 * ```ts
 * const rows = Csv.decodeString(['"one\n', 'two",3']);
 * (await AsyncIter.collectResult(rows)).unwrap(); // [["one\ntwo", "3"]]
 * ```
 * @category decoding
 */
export function decodeString<H extends boolean = false>(chunks: Source<string>, options: DecodeOptions<H> = {}) {
  return records<H, never>(chunks, options, true);
}

/**
 * Read UTF-8 CSV incrementally. A character may span multiple byte chunks.
 *
 * @param chunks - A synchronous or asynchronous iterable of bytes, such as a response body.
 * @param options - See {@link DecodeOptions}.
 * @returns An async generator of record results. The first CSV error or invalid UTF-8 sequence
 *   yields an `Err` and ends the stream.
 * @throws Invalid options throw on first iteration, as in {@link parse}.
 * @example
 * ```ts
 * const bytes = new TextEncoder().encode("name\nJo");
 * (await AsyncIter.collectResult(Csv.decode([bytes], { headers: true }))).unwrap(); // [{ name: "Jo" }]
 * ```
 * @category decoding
 */
export function decode<H extends boolean = false>(chunks: Source<Uint8Array>, options: DecodeOptions<H> = {}) {
  return records(TextStream.decode(chunks), options, false);
}

function writer(options: EncodeOptions) {
  const delimiter = separator(options.delimiter);
  const newline = options.newline ?? "\r\n";
  const { columns } = options;
  if (options.headers && !columns) throw new TypeError("Writing headers requires columns");
  if (newline !== "\n" && newline !== "\r\n") throw new TypeError("Invalid newline");

  function format(input: unknown): string {
    let row: readonly unknown[];
    if (Array.isArray(input)) row = input;
    else if (columns && input && typeof input === "object") {
      const fields = input as Record<string, unknown>;
      row = columns.map(key => Object.hasOwn(fields, key) && fields[key] !== undefined ? fields[key] : "");
    } else throw new TypeError("Expected a row or an object with configured columns");
    if (!row.length) throw new TypeError("CSV rows need at least one field");
    return Array.from(row, value => {
      if (typeof value !== "string") throw new TypeError("Expected a CSV string cell");
      return value.includes(delimiter) || /["\r\n]|^\uFEFF/.test(value) || (row.length === 1 && !value)
        ? `"${value.replaceAll('"', '""')}"` : value;
    }).join(delimiter);
  }
  return { format, newline, header: options.headers ? format(columns) : undefined };
}

const writeError = (cause: unknown) => new StringifyError({
  cause, message: cause instanceof Error ? cause.message : "Cannot serialize to CSV",
});

/**
 * Serialize a table without a trailing newline. Fields containing delimiters, quotes or line
 * breaks are quoted. A single empty cell is written as `""` to distinguish it from an empty table.
 *
 * @param rows - Nonempty string rows or objects with keys selected by `columns`.
 * @param options - See {@link EncodeOptions}.
 * @returns CSV text or a {@link StringifyError} for invalid options or rows.
 * @example
 * ```ts
 * Csv.stringify([["a,b", 'say "hi"']]).unwrap(); // '"a,b","say ""hi"""'
 * Csv.stringify([{ id: "001" }], { columns: ["id"], headers: true }).unwrap(); // "id\r\n001"
 * ```
 * @category encoding
 */
export function stringify(rows: readonly Input[], options: EncodeOptions = {}): Result<string, StringifyError> {
  return Result.try({
    try: () => {
      const { format, header, newline } = writer(options);
      const lines = header === undefined ? [] : [header];
      for (const row of rows) lines.push(format(row));
      return lines.join(newline);
    },
    catch: writeError,
  });
}

/**
 * Write one string per record, including the optional header.
 * Every record ends with the configured newline, including the last.
 *
 * @param rows - A synchronous or asynchronous iterable of string rows or objects.
 * @param options - See {@link EncodeOptions}. Object rows require `columns`.
 * @throws TypeError during iteration for invalid options, empty rows or non-string cells.
 * @example
 * ```ts
 * const lines = Csv.encodeString([["a"], ["b"]], { newline: "\n" });
 * await AsyncIter.collect(lines); // ["a\n", "b\n"]
 * ```
 * @category encoding
 */
export async function* encodeString(rows: Source<Input>, options: EncodeOptions = {}) {
  const { format, header, newline } = writer(options);
  if (header !== undefined) yield header + newline;
  for await (const row of rows) yield format(row) + newline;
}

/**
 * Write one UTF-8 byte array per record, including the optional header.
 * Every record ends with the configured newline, including the last.
 *
 * @param rows - A synchronous or asynchronous iterable of string rows or objects.
 * @param options - See {@link EncodeOptions}. Object rows require `columns`.
 * @throws TypeError during iteration for invalid options, empty rows or non-string cells.
 * @example
 * ```ts
 * const chunks = await AsyncIter.collect(Csv.encode([["a"]]));
 * new TextDecoder().decode(chunks[0]); // "a\r\n"
 * ```
 * @category encoding
 */
export async function* encode(rows: Source<Input>, options?: EncodeOptions) {
  const encoder = new TextEncoder();
  for await (const line of encodeString(rows, options)) yield encoder.encode(line);
}
