import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    dts: true,
    format: ["esm", "cjs"],
    sourcemap: true,
    workspace: ["pkgs/*"],
  },
  test: {
    include: ["./pkgs/*/src/**/*.test.ts", "./pkgs/core/test/**/*.test.ts"],
    coverage: { reporter: ["text", "html"] },
  },
});
