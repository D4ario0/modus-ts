/**
 * Node-specific capabilities. Import only from a Node-compatible application.
 * @example
 * ```ts
 * import { FileSystem, Path, Crypto } from "@modus.ts/platform-node";
 * const file = await FileSystem.readFile(Path.join("data", "invoice.xml"));
 * const fingerprint = file.andThen(Crypto.sha256Hex);
 * ```
 * @module
 */
export * as Crypto from "./Crypto.ts";
export * as FileSystem from "./FileSystem.ts";
export * as Logger from "./Logger.ts";
export * as Path from "./Path.ts";
export { Console, FileSystemError, LogLevel } from "modus.ts/platform";
