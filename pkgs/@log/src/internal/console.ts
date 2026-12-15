import type { Severity } from "../LogLevel.ts";
import type { OutputConsole } from "../Sink.ts";

const methods = { Trace: "trace", Debug: "debug", Info: "info", Warn: "warn", Error: "error", Fatal: "error" } as const;

export function writeConsole(target: OutputConsole, level: Severity, ...args: unknown[]) {
  const write = target[methods[level]] ?? target.log;
  write.call(target, ...args);
}
