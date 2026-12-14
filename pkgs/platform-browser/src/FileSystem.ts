/**
 * Read a `File` or `Blob`, or read and write through a file handle your application
 * already holds (for example from `showOpenFilePicker`). There are no paths, and
 * nothing here opens a picker or requests permission.
 *
 * Operations resolve to a `Result`. Failures are `FileSystemError` values whose `code`
 * is the DOMException name, such as `"NotAllowedError"`.
 *
 * @example
 * ```ts
 * import { FileSystem } from "@modus-ts/platform-browser";
 *
 * const text = await FileSystem.readTextFile(input.files![0]);
 * if (text.isOk()) console.log(text.value);
 * ```
 * @module
 */
import { io, textReader } from "modus-ts/platform/FileSystem";
export { FileSystemError } from "modus-ts/platform/FileSystem";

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
 * @param source - Existing data or a handle obtained by the application.
 * @returns An independent byte array or FileSystemError.
 * @example
 * ```ts
 * import { FileSystem } from "@modus-ts/platform-browser";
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
export const readTextFile = textReader(readFile);

/**
 * Replace a file through a writable handle and commit on close.
 * @param handle - A handle with write permission.
 * @param data - UTF-8 text or raw bytes.
 * @returns A typed error on open, write or commit failure. After a failed write the
 *   handle is aborted, so the file keeps its previous content.
 * @example
 * ```ts
 * const [handle] = await window.showOpenFilePicker();
 * await FileSystem.writeFile(handle, "hello");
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
