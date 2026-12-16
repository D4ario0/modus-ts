import { globSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Resolve each self-reference from its own package, including optional peer entry points.
for (const manifest of globSync("pkgs/*/package.json")) {
  const require = createRequire(resolve(manifest));
  const pkg = require("./package.json");
  for (const key of Object.keys(pkg.exports)) {
    const specifier = pkg.name + key.slice(1);
    try {
      await import(pathToFileURL(require.resolve(specifier)));
    } catch (error) {
      console.error(`${specifier}:`, error);
      process.exitCode = 1;
    }
  }
  console.log(`${pkg.name}: checked ${Object.keys(pkg.exports).length} exports`);
}
