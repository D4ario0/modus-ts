/**
 * Send logs to the terminal or append them to a file in batches. Await `close()` before exit.
 * @example
 * ```ts
 * import { Logger } from "modus.ts";
 * import { terminal, toFile } from "@modus.ts/node/Logger";
 *
 * const file = toFile("app.jsonl").getOrThrow();
 * Logger.make({ sinks: [terminal(), file] }).info("ready");
 * const result = await file.close();
 * if (!result.ok) console.error(result.error);
 * ```
 * @module
 */
import { stdout } from "node:process";
import { Formatter, Sink } from "modus.ts/Log";
import { TaggedError } from "modus.ts/Result";
import { appendFile } from "./FileSystem.ts";

/**
 * Format messages for the console. Color defaults to whether stdout is a terminal.
 * @category output
 */
export function terminal(options: Formatter.PrettyOptions = {}): Sink.Sink {
  const colors = typeof options.colors === "boolean" ? options.colors : stdout.isTTY === true;
  return Sink.console({ formatter: Formatter.pretty({ ...options, colors }) });
}

/**
 * Appending a batch to the destination failed.
 * @category errors
 */
export class FileError extends /* @__PURE__ */ TaggedError("Logger.FileError")<{
  path: string;
  message: string;
  cause: unknown;
}> {}

/**
 * Append UTF-8 lines in batches. The default format is JSON Lines.
 * @param options - New files default to mode `0o600`, subject to the process umask.
 * @returns A sink whose `close()` drains pending writes (check its result for `FileError`),
 *   or `InvalidWindow` if `batchWindow` is not an integer from 0 to 2,147,483,647 ms.
 * @category output
 */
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
