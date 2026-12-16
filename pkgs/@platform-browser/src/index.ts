/**
 * Browser capabilities. File access uses user-provided Blobs or handles.
 * This entry never requests permission or opens a picker on import.
 *
 * `Crypto` is the Web Crypto side of `@modus.ts/crypto`; import `@modus.ts/crypto/Sync`
 * directly for the pure synchronous side.
 * @module
 */
/** @deprecated Import operations directly from @modus.ts/crypto. */
export * as Crypto from "@modus.ts/crypto/Web";
export * as SecureRandom from "@modus.ts/crypto/SecureRandom";
export * as FileSystem from "./FileSystem.ts";
export * as LocalStorage from "./LocalStorage.ts";
