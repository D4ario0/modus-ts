/**
 * Native Node path operations. These are lexical operations and do not access
 * the file system. Use posix or win32 for a specific platform's syntax.
 *
 * Every export is re-exported unchanged from `node:path`; see https://nodejs.org/api/path.html
 * for the full function reference.
 * @example
 * ```ts
 * import { Path } from "@modus-ts/platform-node";
 * Path.posix.join("reports", "2026", "invoice.xml"); // "reports/2026/invoice.xml"
 * ```
 * @module
 */
export {
  basename, delimiter, dirname, extname, format, isAbsolute, join, matchesGlob,
  normalize, parse, posix, relative, resolve, sep, toNamespacedPath, win32,
  type FormatInputPathObject, type ParsedPath,
} from "node:path";
