import { defineConfig } from "tsdown";

export default defineConfig({
  // One output file per source module, so every `exports` subpath maps 1:1 to
  // a file and bundlers can tree-shake at module granularity.
  entry: ["src/**/*.ts"],
  unbundle: true,
  format: "esm",
  platform: "node",
  target: "es2022",
  dts: true,
  sourcemap: true,
  clean: true,
  outDir: "dist",
  // `yaml` is an optional peer dependency; never bundle it.
  deps: { neverBundle: ["yaml"] },
});
