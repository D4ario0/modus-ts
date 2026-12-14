/**
 * Capabilities that behave the same on every host: Web Crypto, console and
 * logging, and the `FileSystem` interface with its `FileSystemError`. This entry
 * point loads no Node built-ins.
 *
 * Add a host at the edge of your application with `@modus-ts/platform-node` or
 * `@modus-ts/platform-browser`. Both re-export these modules and add their own.
 * @module
 */
export * as Crypto from "../crypto/index.ts";
export * as Console from "../logging/Console.ts";
export * as Logger from "../logging/Logger.ts";
export * as LogLevel from "../logging/LogLevel.ts";
export { FileSystemError, type FileSystem } from "./FileSystem.ts";
