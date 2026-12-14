import { Result, TaggedError } from "../internal/result.ts";
import * as Utf8 from "../encoding/Utf8.ts";

/** Host I/O failure. Inspect code for a Node error code or browser exception name. */
export class FileSystemError extends TaggedError("FileSystem.Error")<{
  operation: string;
  code?: string;
  message: string;
  cause: unknown;
}> {}

/**
 * File operations shared by Node paths and browser handles. A browser Blob
 * can be read even when no writable handle is available.
 */
export interface FileSystem<Source, Destination = Source> {
  readFile(source: Source): Promise<Result<Uint8Array<ArrayBuffer>, FileSystemError>>;
  readTextFile(source: Source): Promise<Result<string, FileSystemError | Utf8.DecodeError>>;
  writeFile(destination: Destination, data: string | Uint8Array): Promise<Result<void, FileSystemError>>;
}

/** @internal Convert a host exception into a typed I/O error. */
export function io<T>(operation: string, fn: () => Promise<T>): Promise<Result<T, FileSystemError>> {
  return Result.tryPromise({
    try: fn,
    catch: cause => {
      const code = cause instanceof Error && "code" in cause && typeof cause.code === "string"
        ? cause.code : cause instanceof Error ? cause.name : undefined;
      return new FileSystemError({ operation, code, cause, message: `${operation} failed${code ? " (" + code + ")" : ""}` });
    },
  });
}

/** @internal Decode consistently across hosts, rejecting malformed UTF-8. */
export const textReader = <Source>(read: FileSystem<Source>["readFile"]) =>
  async (source: Source) => (await read(source)).andThen(Utf8.decode);
