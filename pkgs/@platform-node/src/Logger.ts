/**
 * Optional terminal and file sinks for `modus.ts/Log`.
 * @example
 * ```ts
 * import { Logger } from "modus.ts/Log";
 * import { terminal, toFile } from "@modus.ts/node/Logger";
 *
 * const file = toFile("app.jsonl");
 * Logger.make({ sinks: [terminal(), file] }).info("ready");
 * const result = await file.close();
 * ```
 * @module
 */
import { stdout } from "node:process";
import { Formatter, Sink } from "modus.ts/Log";
import { TaggedError } from "modus.ts/Result";
import { appendFile } from "./FileSystem.ts";

/** Pretty terminal output with automatic color detection. */
export function terminal(options: Formatter.PrettyOptions = {}): Sink.Sink {
  const colors = typeof options.colors === "boolean" ? options.colors : stdout.isTTY === true;
  return Sink.console({ formatter: Formatter.pretty({ ...options, colors }) });
}

/** Appending a batch to the destination failed. */
export class FileError extends /* @__PURE__ */ TaggedError("Logger.FileError")<{
  path: string;
  message: string;
  cause: unknown;
}> {}

/** Append UTF-8 lines in batches. Defaults to JSON lines and owner-only creation permissions.
 * Await close() to drain writes and check for failures. */
export function toFile(path: string, options: {
  formatter?: Formatter.Formatter<string>;
  batchWindow?: number;
  mode?: number;
} = {}) {
  return Sink.batched<string, FileError>(options.formatter ?? Formatter.json, {
    window: options.batchWindow,
    flush: async messages => {
      const write = await appendFile(path, messages.join("\n") + "\n", { mode: options.mode ?? 0o600 });
      return write.mapError(error =>
        new FileError({ path, cause: error.cause, message: "Unable to append log entries" }));
    },
  });
}
