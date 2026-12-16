/**
 * Promise-based file operations for Node. Paths are strings or `file:` URLs.
 * Binary reads return a plain `Uint8Array`.
 *
 * Every operation resolves to a `Result`. Expected I/O failures (missing file,
 * permission denied, file exists) are `FileSystemError` values whose `code` is the
 * Node error code, such as `"ENOENT"`. A throw means a bug.
 *
 * @example
 * ```ts
 * import { FileSystem } from "@modus.ts/node";
 *
 * const text = await FileSystem.readTextFile("notes.txt");
 * if (text.isError() && text.error._tag === "FileSystem.Error" && text.error.code === "ENOENT") {
 *   await FileSystem.writeFile("notes.txt", "first note\n", { exclusive: true });
 * }
 * ```
 * @module
 */
import * as fs from "node:fs/promises";
import { Result, TaggedError } from "modus.ts/Result";
import * as Utf8 from "@modus.ts/encoding/Utf8";

/** Host I/O failure. `code` is the Node error code, such as `"ENOENT"`. */
export class FileSystemError extends TaggedError("FileSystem.Error")<{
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
 * Read a complete file into independent bytes.
 * @param path - File path or file URL.
 * @returns File contents or a typed I/O error.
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
 * @param path - File path or file URL.
 * @param data - Text or the visible bytes of a typed array.
 * @param options - Optional exclusive creation and permissions.
 * @returns A Result indicating whether the write completed.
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
 * @param path - File path or file URL.
 * @param data - Text or bytes.
 * @param options - `mode` applies only when the file is created.
 * @category writing
 */
export const appendFile = (path: Path, data: string | Uint8Array, options?: Pick<WriteOptions, "mode">) =>
  io("appendFile", () => fs.appendFile(path, data, { mode: options?.mode }));

/**
 * Create a directory and any missing parents. An existing directory is not an error.
 * @param path - Directory path or file URL.
 * @category directories
 */
export const makeDirectory = (path: Path) =>
  io("makeDirectory", async () => { await fs.mkdir(path, { recursive: true }); });

/**
 * List the names of a directory's direct children, in the host's order (not sorted).
 * @param path - Directory path or file URL.
 * @category directories
 */
export const readDirectory = (path: Path) => io("readDirectory", () => fs.readdir(path));

/**
 * Read metadata (size, modification time, type), following symbolic links.
 * @param path - File or directory path.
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
  return result.isError() && (result.error.code === "ENOENT" || result.error.code === "ENOTDIR")
    ? Result.ok(false)
    : result.map(() => true);
}
