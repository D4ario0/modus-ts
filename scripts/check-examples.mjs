#!/usr/bin/env node
// Type-check the ```ts examples in TSDoc comments and docs/*.mdx of the given packages.
//   node scripts/check-examples.mjs pkgs/@pki pkgs/@net
// Each example becomes the body of an async function in its own file, with the package's
// modules imported when the example does not import them itself. Names an example leaves to
// the reader (`pem`, `key`, `password`, ...) are undeclared, so "cannot find name" errors are
// ignored. Everything else, such as a misspelled function, a wrong argument or a missing
// property, fails the check.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const ignored = new Set([
  2304, // Cannot find name.
  2552, // Cannot find name. Did you mean ...?
  18004, // No value exists in scope for the shorthand property.
  7005, 7006, 7034, // Implicit any from undeclared inputs.
]);
const root = process.cwd();
let failed = false;

function files(dir, extension) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "internal" ? [] : files(path, extension);
    return path.endsWith(extension) ? [path] : [];
  });
}

/** Code blocks with the source line of their first code line. */
function blocks(path) {
  const lines = readFileSync(path, "utf8").split("\n");
  const doc = path.endsWith(".ts");
  const found = [];
  let current;
  lines.forEach((line, index) => {
    const text = doc ? line.replace(/^\s*\* ?/, "") : line;
    if (doc && !/^\s*\*/.test(line)) { current = undefined; return; }
    if (!current && /^```(ts|typescript)\s*$/.test(text.trim())) current = { line: index + 2, code: [] };
    else if (current && text.trim() === "```") { found.push(current); current = undefined; }
    else if (current) current.code.push(text);
  });
  return found;
}

function exportsOf(dir) {
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const index = readFileSync(join(dir, "src/index.ts"), "utf8");
  const names = [...index.matchAll(/export \* as (\w+)|export \{ (\w+) \}/g)].map(match => match[1] ?? match[2]);
  return { name: pkg.name, names };
}

const targets = process.argv.slice(2);
if (!targets.length) {
  for (const name of readdirSync("pkgs")) {
    const dir = join("pkgs", name);
    if (existsSync(join(dir, "package.json")) && existsSync(join(dir, "src/index.ts"))) targets.push(dir);
  }
}
for (const target of targets) {
  const dir = resolve(target);
  const { name, names } = exportsOf(dir);
  const out = join(dir, ".examples");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out);
  const origins = new Map();
  let count = 0;
  for (const source of [...files(join(dir, "src"), ".ts"), ...files(join(dir, "docs"), ".mdx")]) {
    for (const block of blocks(source)) {
      const imports = block.code.filter(line => /^import\s/.test(line));
      const body = block.code.filter(line => !/^import\s/.test(line))
        .map(line => line.replace(/^export default /, "const _default = "));
      const imported = new Set(imports.flatMap(line => (/\{([^}]*)\}/.exec(line)?.[1] ?? "").split(",").map(part => part.trim().split(/\s+as\s+/).pop())));
      for (const line of imports) {
        const namespace = /^import \* as (\w+)/.exec(line);
        if (namespace) imported.add(namespace[1]);
      }
      const missing = names.filter(item => !imported.has(item));
      const file = `example${++count}.ts`;
      const header = [...imports, ...(missing.length ? [`import { ${missing.join(", ")} } from "${name}";`] : []), "export {};"];
      writeFileSync(join(out, file), [...header, "export async function example() {", ...body, "}", ""].join("\n"));
      origins.set(file, { source, line: block.line, offset: header.length + 1 });
    }
  }
  writeFileSync(join(out, "tsconfig.json"), JSON.stringify({
    extends: "../tsconfig.json",
    compilerOptions: { noUnusedLocals: false, noUnusedParameters: false, allowUnreachableCode: true, noEmit: true },
    include: ["*.ts"],
  }));
  let output = "";
  try {
    output = execFileSync("pnpm", ["exec", "tsc", "-p", out, "--pretty", "false"], { cwd: dir, encoding: "utf8", stdio: "pipe" });
  } catch (error) {
    output = String(error.stdout ?? "") + String(error.stderr ?? "");
  }
  const errors = [];
  for (const line of output.split("\n")) {
    const match = /^(?:.*[\\/])?(example\d+\.ts)\((\d+),(\d+)\): error TS(\d+): (.*)$/.exec(line.trim());
    if (!match) continue;
    const [, file, at, , code, message] = match;
    if (ignored.has(Number(code))) continue;
    const origin = origins.get(file);
    errors.push(`${relative(root, origin.source)}:${origin.line + Number(at) - origin.offset - 1}: TS${code} ${message}`);
  }
  rmSync(out, { recursive: true, force: true });
  console.log(`${name}: ${count} examples, ${errors.length} errors`);
  for (const error of errors) console.log("  " + error);
  if (errors.length) failed = true;
}
process.exit(failed ? 1 : 0);
