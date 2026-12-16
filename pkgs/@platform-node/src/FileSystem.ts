/**
 * Read and write files, create and list directories, and inspect paths in Node.
 * Pass a native path string or a `file:` URL.
 *
 * Every operation resolves to a `Result`. Expected I/O failures (missing file,
 * permission denied, file exists) are `FileSystemError` values whose `code` is the
 * Node error code, such as `"ENOENT"`. Strict text reads can also fail with `Utf8.DecodeError`.
 *
 * @example
 * ```ts
 * import { FileSystem } from "@modus.ts/node";
 *
 * const text = await FileSystem.readTextFile("notes.txt");
 * if (!text.ok && text.error._tag === "FileSystem.Error" && text.error.code === "ENOENT") {
 *   await FileSystem.writeFile("notes.txt", "first note\n", { exclusive: true });
 * }
 * ```
 * @module
 */
import * as fs from "node:fs/promises";
import { Result, TaggedError } from "modus.ts/Result";
import * as Utf8 from "modus.ts/Utf8";

/**
 * Host I/O failure. `code` is the Node error code, such as `"ENOENT"`.
 * @category errors
 */
export class FileSystemError extends /* @__PURE__ */ TaggedError("FileSystem.Error")<{
  operation: string;
  code?: string;
  message: string;
  cause: unknown;
}> {}

const io = <T>(operation: string, fn: () => Promise<T>) =>
  Result.try(fn, cause => {
    const code = cause instanceof Error && "code" in cause && typeof cause.code === "string"
      ? cause.code : cause instanceof Error ? cause.name : undefined;
    return new FileSystemError({ operation, code, cause, message: `${operation} failed${code ? " (" + code + ")" : ""}` });
  });

/** Node paths accept native path strings or file URLs. */
export type Path = string | URL;

/**
 * Read a complete file without decoding it.
 * @returns An independent `Uint8Array`, or `FileSystemError` if the read fails.
 * @example
 * ```ts
 * const bytes = await FileSystem.readFile("invoice.xml");
 * ```
 * @category reading
 */
export const readFile = (path: Path) => io("readFile", async () => new Uint8Array(await fs.readFile(path)));

/**
 * Read a whole file as strict UTF-8. Malformed bytes return `Utf8.DecodeError` rather than
 * being replaced with U+FFFD.
 * @example
 * ```ts
 * const text = await FileSystem.readTextFile("config.json");
 * ```
 * @category reading
 */
export const readTextFile = (path: Path) =>
  readFile(path).flatMap(bytes => Utf8.decode(bytes));

/** Creation permissions and overwrite policy for a file. */
export interface WriteOptions {
  /** Permissions for new files, subject to the process umask. */
  readonly mode?: number;
  /** Fail with EEXIST if a file already exists. */
  readonly exclusive?: boolean;
}

/**
 * Write bytes or UTF-8 text, replacing existing content by default.
 * @param data - Text or the visible bytes of a typed array.
 * @param options - `exclusive` prevents overwriting. `mode` applies only to newly created files.
 * @returns `FileSystemError` with code `EEXIST` if exclusive creation finds an existing file.
 * @example
 * ```ts
 * const saved = await FileSystem.writeFile("report.txt", "ready", { exclusive: true });
 * ```
 * @category writing
 */
export const writeFile = (path: Path, data: string | Uint8Array, options: WriteOptions = {}) =>
  io("writeFile", () => fs.writeFile(path, data, { flag: options.exclusive ? "wx" : "w", mode: options.mode }));

/**
 * Append bytes or UTF-8 text, creating the file if it is absent. No separator is added.
 * @param options - `mode` applies only when the file is created.
 * @category writing
 */
export const appendFile = (path: Path, data: string | Uint8Array, options?: Pick<WriteOptions, "mode">) =>
  io("appendFile", () => fs.appendFile(path, data, { mode: options?.mode }));

/**
 * Create a directory and any missing parents. An existing directory is not an error.
 * @category directories
 */
export const makeDirectory = (path: Path) =>
  io("makeDirectory", async () => { await fs.mkdir(path, { recursive: true }); });

/**
 * List the names of a directory's direct children, in the host's order (not sorted).
 * @category directories
 */
export const readDirectory = (path: Path) => io("readDirectory", () => fs.readdir(path));

/**
 * Read metadata (size, modification time, type), following symbolic links.
 * @category metadata
 */
export const stat = (path: Path) => io("stat", () => fs.stat(path));

/**
 * Check whether a path exists. A missing path (or a missing parent directory) is `Ok(false)`.
 * Permission errors and other host failures stay errors, since they do not mean "absent".
 * @example
 * ```ts
 * const present = await FileSystem.exists("report.txt"); // Ok(true) or Ok(false)
 * ```
 * @category metadata
 */
export async function exists(path: Path): Promise<Result<boolean, FileSystemError>> {
  const result = await stat(path);
  return !result.ok && (result.error.code === "ENOENT" || result.error.code === "ENOTDIR")
    ? Result.ok(false)
    : result.map(() => true);
}
