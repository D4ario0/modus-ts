import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig } from "vite-plus";

const packages = globSync("pkgs/*/package.json", { cwd: import.meta.dirname })
  .map((file) => JSON.parse(readFileSync(join(import.meta.dirname, file), "utf8")))
  .filter((pkg) => !pkg.private);
const names = new Set<string>(packages.map((pkg) => pkg.name));
const release = (name: string) => `release:${name}`;
const releases = Object.fromEntries(
  packages.map((pkg) => {
    const dependencies = Object.keys({
      ...pkg.dependencies,
      ...pkg.optionalDependencies,
      ...pkg.peerDependencies,
    });
    return [release(pkg.name), {
      // A wildcard task selection must never publish without explicit opt-in.
      command: process.env.MODUS_PUBLISH === "1"
        ? `pnpm --filter ${pkg.name} --fail-if-no-match publish --access public`
        : `echo Plan only: ${pkg.name} - set MODUS_PUBLISH=1 to publish`,
      dependsOn: dependencies.filter((name) => names.has(name)).map(release),
      cache: false,
    }];
  }),
);

export default defineConfig({
  run: {
    tasks: {
      ...releases,
      "release:all": { command: [], dependsOn: Object.keys(releases), cache: false },
      "website:build": {
        command: "pnpm --filter website build",
        dependsOn: ["check:exports"],
        cache: {
          env: ["SITE_URL"],
          input: [
            "website/src/**", "website/public/**", "website/*.{mjs,json}",
            "pkgs/*/src/**", "pkgs/*/docs/**", "pkgs/*/package.json", "pkgs/*/tsconfig*.json",
            "pnpm-lock.yaml", "pnpm-workspace.yaml", "patches/**",
          ],
          output: ["website/dist/**"],
        },
      },
    },
  },
  test: {
    include: ["./pkgs/core/test/**/*.test.ts"],
    coverage: { reporter: ["text", "html"] },
  },
});
