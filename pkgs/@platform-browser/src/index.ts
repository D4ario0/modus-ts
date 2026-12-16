/**
 * Browser capabilities. File access uses user-provided Blobs or handles.
 * This entry never requests permission or opens a picker on import.
 * For Web Crypto and SecureRandom, import `@modus.ts/crypto` directly.
 * @module
 */
export * as FileSystem from "./FileSystem.ts";
export * as LocalStorage from "./LocalStorage.ts";
