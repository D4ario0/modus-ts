/**
 * The `modus-ts` logger with Node defaults: pretty terminal output with ANSI colors
 * when stdout is a TTY, and `toFile` for batched file output.
 *
 * Everything from `modus-ts/logger` is re-exported, so this one import is enough.
 *
 * @example
 * ```ts
 * import { Logger } from "@modus-ts/platform-node";
 *
 * const log = Logger.create({ annotations: { service: "billing" } });
 * log.info("started", { port: 8080 });
 * ```
 * @module
 */
import { stdout } from "node:process";
import { appendFile } from "./FileSystem.ts";
import { TaggedError } from "modus-ts";
import { batched, type Batched, type Logger } from "modus-ts/logger";
import * as shared from "modus-ts/logger";

export * from "modus-ts/logger";

/** Format for the terminal, detecting ANSI support from stdout unless colors are explicit. */
export function consolePretty(options: shared.PrettyOptions = {}): Logger {
  const colors = typeof options.colors === "boolean" ? options.colors : stdout.isTTY === true;
  return shared.consolePretty({ mode: "tty", ...options, colors });
}

/** Force terminal formatting with Node color detection. */
export const consolePrettyTty = (options?: shared.PrettyOptions) => consolePretty({ ...options, mode: "tty" });

/** Node default output. Redirected stdout uses plain text. */
export const defaultLogger = consolePretty();

/** Create an independent logger with Node terminal defaults or a caller-supplied destination. */
export const create = (settings: shared.Settings = {}) =>
  shared.create({ ...settings, logger: settings.logger ?? defaultLogger });

/** Appending a batch to the destination failed. */
export class FileError extends TaggedError("Logger.FileError")<{
  path: string;
  message: string;
  cause: unknown;
}> {}

/**
 * Append UTF-8 lines in batches. The file opens on the first flush and new files
 * default to owner-only permissions. Await close to observe final write failures.
 * @param logger - Text formatter, typically Logger.formatJson or Logger.formatLogFmt.
 * @param path - Destination file. Its parent directory must exist.
 * @param options - Optional batch window in milliseconds and creation permissions.
 * @returns A logger whose flush and close report FileError on write failure.
 * @example
 * ```ts
 * import { Logger } from "modus-ts";
 * import { toFile } from "@modus-ts/platform-node/Logger";
 * const file = toFile(Logger.formatJson, "app.jsonl");
 * Logger.create({ logger: file }).info("ready");
 * const result = await file.close();
 * ```
 * @category output
 */
export function toFile<M>(
  logger: Logger<M, string>, path: string, options: { batchWindow?: number; mode?: number } = {},
): Batched<M, FileError> {
  return batched<M, string, FileError>(logger, {
    window: options.batchWindow,
    flush: async messages => {
      const write = await appendFile(path, messages.join("\n") + "\n", { mode: options.mode ?? 0o600 });
      return write.mapError(error =>
        new FileError({ path, cause: error.cause, message: "Unable to append log entries" }));
    },
  });
}
