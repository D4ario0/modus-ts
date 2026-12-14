import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const pkgs = fileURLToPath(new URL('../../../pkgs/', import.meta.url));
export const library = join(pkgs, 'modus/');

export interface ModuleEntry {
  title: string;
  summary?: string;
  /** Collection id, e.g. `api/str` or `api/node/crypto`. */
  id: string;
  /** Package directory holding the tsconfig used by TypeDoc. */
  root: string;
  /** Import line shown when the module summary does not already contain it. */
  statement: string;
}

// Extras exposes only subpaths. Discover them from the package's public exports.
const extrasRoot = join(pkgs, 'extras/');
const extras = JSON.parse(readFileSync(join(extrasRoot, 'package.json'), 'utf8')) as {
  name: string;
  exports: Record<string, string>;
};
export const companionPackages = [
  { id: 'extras', name: extras.name, root: extrasRoot,
    files: Object.keys(extras.exports).map(key => key.slice(2)) },
  { id: 'node', name: '@modus.ts/platform-node', label: 'Node', root: join(pkgs, 'platform-node/'),
    files: ['Crypto', 'FileSystem', 'Logger', 'Path'] },
  { id: 'browser', name: '@modus.ts/platform-browser', label: 'Browser', root: join(pkgs, 'platform-browser/'),
    files: ['FileSystem', 'LocalStorage'] },
];

export function packageModules(pkg: (typeof companionPackages)[number]) {
  const modules = new Map<string, ModuleEntry>();
  for (const title of pkg.files) {
    const path = pkg.id === 'extras'
      ? join(pkg.root, extras.exports['./' + title]!)
      : join(pkg.root, 'src', title + '.ts');
    const doc = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
    const summary = ts.getJSDocCommentsAndTags(doc.statements[0]!).find(ts.isJSDoc)?.comment;
    modules.set(path, {
      title, id: `api/${pkg.id}/${title.toLowerCase()}`, root: pkg.root,
      summary: typeof summary === 'string' ? summary.split('\n\n')[0]!.replace(/\s+/g, ' ') : undefined,
      statement: pkg.id === 'extras'
        ? `import * as ${title === 'Math' ? 'IntegerMath' : title} from "${pkg.name}/${title}";`
        : `import { ${title} } from "${pkg.name}";`,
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
    const summary = ts.getJSDocCommentsAndTags(statement).find(ts.isJSDoc)?.comment;
    modules.set(join(src, statement.moduleSpecifier.text), {
      title, id: 'api/' + title.toLowerCase(), root: library,
      summary: typeof summary === 'string' ? summary : undefined,
      statement: `import { ${title} } from "modus.ts";`,
    });
  }
  modules.set(join(src, 'crypto/CryptoError.ts'), {
    title: 'CryptoError', summary: 'Typed cryptographic failures.', id: 'api/cryptoerror', root: library,
    statement: 'import { CryptoError, isCryptoError } from "modus.ts";',
  });
  modules.set(join(src, 'encoding/Yaml.ts'), {
    title: 'Yaml', summary: 'YAML parsing and serialization.', id: 'api/yaml', root: library,
    statement: 'import * as Yaml from "modus.ts/encoding/Yaml";',
  });
  return modules;
}
