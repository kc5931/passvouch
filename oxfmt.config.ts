import { defineConfig } from "oxfmt";

export default defineConfig({
  sortImports: true,
  jsdoc: true,
  sortTailwindcss: true,
  ignorePatterns: [
    "contracts/**",
    "dist/**",
    ".output/**",
    ".wrangler/**",
    ".tanstack/**",
    ".scratch/**",
    "BLUEPRINT.md",
    "docs/**",
    "bun.lock",
    "src/routeTree.gen.ts",
    "worker-configuration.d.ts",
  ],
});
