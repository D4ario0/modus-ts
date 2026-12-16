/**
 * Read bytes or strict UTF-8 from a `File`, `Blob` or handle. Write through an existing writable handle.
 * This module does not open a picker or request permission.
 *
 * Check `FileSystemError.code` for the browser error name, such as `NotAllowedError`.
 * Invalid UTF-8 returns `Utf8.DecodeError`.
 *
 * @example
 * ```ts
 * import { FileSystem } from "@modus.ts/browser";
 *
 * const text = await FileSystem.readTextFile(new Blob(["invoice"]));
 * if (text.ok) console.log(text.value); // "invoice"
 * ```
 * @module
 */
import { Result, TaggedError } from "modus.ts/Result";
import * as Utf8 from "modus.ts/Utf8";

/**
 * Host I/O failure. `code` is the DOMException name.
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
    const code = cause instanceof Error ? cause.name : undefined;
    return new FileSystemError({ operation, code, cause, message: `${operation} failed${code ? " (" + code + ")" : ""}` });
  });

/** Minimal read interface implemented by FileSystemFileHandle. */
export interface ReadHandle {
  getFile(): Promise<Blob>;
}

/** Writable handles must support committing and aborting a write. */
export interface WriteHandle {
  createWritable(): Promise<{
    write(data: string | Uint8Array<ArrayBuffer>): Promise<void>;
    close(): Promise<void>;
    abort(): Promise<void>;
  }>;
}

/**
 * Read bytes from a Blob, File or file handle.
 * @returns An independent byte array or `FileSystemError`.
 * @example
 * ```ts
 * const bytes = await FileSystem.readFile(new Blob(["hello"]));
 * ```
 * @category reading
 */
export const readFile = (source: Blob | ReadHandle) => io("readFile", async () => {
  const blob = "getFile" in source ? await source.getFile() : source;
  return new Uint8Array(await blob.arrayBuffer());
});

/**
 * Read strict UTF-8 from a Blob, File or file handle. Malformed input is `Utf8.DecodeError`.
 * @example
 * ```ts
 * const text = await FileSystem.readTextFile(new Blob(["hello"])); // Ok("hello")
 * ```
 * @category reading
 */
export const readTextFile = (source: Blob | ReadHandle) =>
  readFile(source).flatMap(bytes => Utf8.decode(bytes));

/**
 * Replace a file through a writable handle and commit on close.
 * @returns `FileSystemError` if opening, writing or closing fails. The writer attempts to abort
 *   after a failed write or close.
 * @example
 * ```ts
 * function save(handle: FileSystem.WriteHandle) {
 *   return FileSystem.writeFile(handle, "hello");
 * }
 * ```
 * @category writing
 */
export const writeFile = (handle: WriteHandle, data: string | Uint8Array) => io("writeFile", async () => {
  const writer = await handle.createWritable();
  try {
    await writer.write(typeof data === "string" ? data : new Uint8Array(data));
    await writer.close();
  } catch (cause) {
    try { await writer.abort(); } catch { /* Preserve the original write failure. */ }
    throw cause;
  }
});
