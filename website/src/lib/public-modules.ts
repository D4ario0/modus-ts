import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const pkgs = fileURLToPath(new URL('../../../pkgs/', import.meta.url));
export const library = join(pkgs, 'core/');

export interface ModuleEntry {
  title: string;
  summary?: string;
  /** Collection id, e.g. `api/str` or `api/node/crypto`. */
  id: string;
  /** Package directory holding the tsconfig used by TypeDoc. */
  root: string;
  /** Import line shown when the module summary does not already contain it. */
  statement: string;
  /** Named external re-exports that TypeDoc omits, e.g. node:path. */
  externalExports?: string[];
  /** Hand-written `docs/<Module>.mdx` of the package, shown before the generated API. */
  narrative?: string;
}

/**
 * Companion packages. Each may hold a `docs/` folder: `docs/index.mdx` is the package overview page
 * and `docs/<Module>.mdx` is the narrative shown above that module's JSDoc-generated API.
 */
export const companionPackages = [
  { id: 'data-structures', name: '@modus.ts/data-structures', root: join(pkgs, '@data-structures/'),
    files: ['Map', 'Set', 'Tuple', 'NamedTuple', 'Queue', 'PriorityQueue', 'Graph', 'Trie'] },
  { id: 'http', name: '@modus.ts/http', root: join(pkgs, '@http/'),
    files: ['HttpClient', 'HttpError', 'HttpBody', 'MediaType', 'FormData', 'HttpStatus', 'Cookies', 'Url'] },
  { id: 'persistence', name: '@modus.ts/persistence', label: 'Persistence', root: join(pkgs, '@persistence/'),
    files: ['KeyValueStore/KeyValueStore', 'KeyValueStore/MemoryAdapter', 'KeyValueStore/CacheAside', 'KeyValueStore/CacheCodec', 'KeyValueStore/TypedCache',
      'Key/Key', 'BlobStorage/BlobStorage', 'BlobStorage/MemoryBlobAdapter', 'RateLimit/RateLimiter', 'RateLimit/MemoryRateLimitAdapter', 'PersistenceError'] },
  { id: 'encoding', name: '@modus.ts/encoding', root: join(pkgs, '@encoding/'),
    files: ['EncodingError', 'Base45', 'Csv', 'Xml', 'Toml', 'Yaml'] },
  { id: 'crypto', name: '@modus.ts/crypto', label: 'Crypto', root: join(pkgs, '@crypto/'),
    files: ['Web', 'Sync', 'SecureRandom', 'CryptoError'] },
  { id: 'net', name: '@modus.ts/net', label: 'Net', root: join(pkgs, '@net/'),
    files: ['Ip', 'IpInterface', 'Host', 'Dns', 'AddressResolver', 'NetError'] },
  { id: 'pki', name: '@modus.ts/pki', label: 'PKI', root: join(pkgs, '@pki/'),
    files: ['Pkcs12', 'X509', 'Csr', 'Cms', 'Tsp', 'Chain', 'Crl', 'Ocsp', 'Key', 'Pem', 'Der', 'Asn1'] },
  { id: 'math', name: '@modus.ts/math', label: 'Math', root: join(pkgs, '@math/'),
    files: ['BigDecimal', 'Rational', 'Stats', 'IntegerMath', 'MathError'] },
  { id: 'i18n', name: '@modus.ts/i18n', label: 'i18n', root: join(pkgs, '@i18n/'),
    files: ['Locale', 'Translations', 'Format'] },
  { id: 'node', name: '@modus.ts/node', label: 'Node', root: join(pkgs, '@platform-node/'),
    files: ['Crypto', 'Pki', 'Dns', 'FileSystem', 'Logger', 'Path'] },
  { id: 'browser', name: '@modus.ts/browser', label: 'Browser', root: join(pkgs, '@platform-browser/'),
    files: ['FileSystem', 'LocalStorage'] },
];

type Companion = (typeof companionPackages)[number];

/** Packages whose modules sit at the top level of the API (`api/json`), not under `api/<package>/`. */
const shared = ['data-structures', 'http', 'encoding'];
/** Packages whose modules are imported by subpath, because the root only re-exports some of them. */
const subpath = ['encoding', 'math', 'i18n'];

/** Import lines for modules that are not a root export of their package. */
const statements: Record<string, string> = {
  'node/Logger': 'import * as Logger from "@modus.ts/node/Logger";',
  'crypto/Web': 'import { Hash, Mac, Aead, Signature } from "@modus.ts/crypto";',
  'crypto/Sync': 'import * as Sync from "@modus.ts/crypto/Sync";',
  'http/HttpError': 'import { isHttpError, type HttpError } from "@modus.ts/http";',
  'persistence/KeyValueStore': 'import { KeyValueStore, MemoryAdapter } from "@modus.ts/persistence";',
  'persistence/MemoryAdapter': 'import { KeyValueStore, MemoryAdapter } from "@modus.ts/persistence";',
  'persistence/CacheAside': 'import { cacheAside, SingleFlight } from "@modus.ts/persistence";',
  'persistence/CacheCodec': 'import { jsonCodec, schemaCodec } from "@modus.ts/persistence";',
  'persistence/TypedCache': 'import { TypedCache } from "@modus.ts/persistence";',
  'persistence/Key': 'import { defineKey, TupleKeyring } from "@modus.ts/persistence";',
  'persistence/BlobStorage': 'import { BlobStorage, MemoryBlobAdapter } from "@modus.ts/persistence";',
  'persistence/MemoryBlobAdapter': 'import { BlobStorage, MemoryBlobAdapter } from "@modus.ts/persistence";',
  'persistence/RateLimiter': 'import { RateLimiter, MemoryRateLimitAdapter } from "@modus.ts/persistence";',
  'persistence/MemoryRateLimitAdapter': 'import { RateLimiter, MemoryRateLimitAdapter } from "@modus.ts/persistence";',
  'persistence/PersistenceError': 'import { isPersistenceError } from "@modus.ts/persistence";',
};

/** A `.mdx` file's frontmatter and body. Plain Markdown only: it is rendered like the generated pages. */
function mdx(path: string) {
  if (!existsSync(path)) return undefined;
  const text = readFileSync(path, 'utf8');
  const match = text.match(/^---\n([\s\S]*?)\n---\n?/);
  const field = (name: string) => match?.[1]!.match(new RegExp(`^${name}:\\s*(.+)$`, 'm'))?.[1]!.replace(/^["']|["']$/g, '');
  return { title: field('title'), description: field('description'), body: text.slice(match?.[0].length ?? 0).trim() };
}

/** The `docs/index.mdx` overview page of each package that has one. */
export function packageOverviews() {
  return companionPackages.flatMap(pkg => {
    const page = mdx(join(pkg.root, 'docs/index.mdx'));
    return page ? [{
      id: `api/${pkg.id}`, root: pkg.root, pkg,
      title: page.title ?? pkg.name, description: page.description ?? pkg.name + ' overview', body: page.body,
    }] : [];
  });
}

export function packageModules(pkg: Companion) {
  const modules = new Map<string, ModuleEntry>();
  for (const file of pkg.files) {
    // Entries are paths under `src/`, e.g. `Csv` or `KeyValueStore/CacheAside`. The title is the file name.
    const title = file.split('/').at(-1)!;
    const path = join(pkg.root, 'src', file + '.ts');
    const doc = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
    // The first declaration may have its own JSDoc immediately after the module comment.
    const summary = ts.getTextOfJSDocComment(doc.statements[0]!.getChildren().find(ts.isJSDoc)?.comment);
    modules.set(path, {
      title, root: pkg.root,
      externalExports: doc.statements.flatMap(s =>
        ts.isExportDeclaration(s) && s.moduleSpecifier && ts.isStringLiteral(s.moduleSpecifier) &&
        s.moduleSpecifier.text.startsWith('node:') && s.exportClause && ts.isNamedExports(s.exportClause)
          ? s.exportClause.elements.map(e => e.name.text) : []),
      id: shared.includes(pkg.id) ? `api/${title.toLowerCase()}` : `api/${pkg.id}/${title.toLowerCase()}`,
      summary: summary?.split('\n\n')[0]!.replace(/\{@link ([^}]+)\}/g, '$1').replace(/\s+/g, ' '),
      narrative: mdx(join(pkg.root, 'docs', title + '.mdx'))?.body,
      statement: statements[`${pkg.id}/${title}`] ?? (subpath.includes(pkg.id)
        ? `import * as ${title} from "${pkg.name}/${title}";`
        : `import { ${title} } from "${pkg.name}";`),
    });
  }
  return modules;
}

// Convert each namespace source directly so TypeDoc preserves its @module examples.
export function publicModules() {
  const src = join(library, 'src');
  const index = join(src, 'index.ts');
  const file = ts.createSourceFile(index, readFileSync(index, 'utf8'), ts.ScriptTarget.Latest, true);
  const modules = new Map<string, ModuleEntry>();
  for (const statement of file.statements) {
    if (!ts.isExportDeclaration(statement) || !statement.exportClause ||
        !ts.isNamespaceExport(statement.exportClause) || !statement.moduleSpecifier ||
        !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const title = statement.exportClause.name.text;
    const summary = ts.getTextOfJSDocComment(ts.getJSDocCommentsAndTags(statement).find(ts.isJSDoc)?.comment);
    modules.set(join(src, statement.moduleSpecifier.text), {
      title, id: 'api/' + title.toLowerCase(), root: library,
      summary,
      statement: `import { ${title} } from "modus.ts";`,
    });
  }
  return modules;
}
