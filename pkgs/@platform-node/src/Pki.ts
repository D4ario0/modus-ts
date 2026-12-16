/**
 * Native certificates and PKCS#12 keystores on `node:crypto`, sharing the `@modus.ts/pki` readers.
 * Import `@modus.ts/pki` directly for the portable version without Node built-ins.
 *
 * @example
 * ```ts
 * import { Pkcs12, X509 } from "@modus.ts/node/Pki";
 *
 * const signer = Pkcs12.identity(pfx, "password", Date.now() / 1000).getOrThrow();
 * const cert = X509.parse(signer.certificateDer).getOrThrow(); // node:crypto X509Certificate
 * ```
 * @module
 */
export * as X509 from "./Pki/X509.ts";
export * as Pkcs12 from "./Pki/Pkcs12.ts";
