/**
 * Browser capabilities. File access uses user-provided Blobs or handles.
 * This entry never requests permission or opens a picker on import.
 * @module
 */
export { Console, Crypto, FileSystemError, Logger, LogLevel } from "modus.ts/platform";
export * as FileSystem from "./FileSystem.ts";
export * as LocalStorage from "./LocalStorage.ts";
