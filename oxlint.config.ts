import { defineConfig } from "oxlint";

export default defineConfig({
  plugins: [
    "import",
    "jsdoc",
    "oxc",
    "promise",
    "react",
    "typescript",
    "unicorn",
    "jsx-a11y",
    "vitest",
  ],
  categories: {
    correctness: "error",
    perf: "warn",
    suspicious: "warn",
  },
  rules: {
    // brace / control flow
    curly: ["warn", "multi"],
    "no-else-return": "warn",
    "unicorn/no-lonely-if": "warn",
    "react/react-in-jsx-scope": "off",
    // size limits
    "max-lines-per-function": ["warn", { max: 100 }],
    "max-lines": "warn",
    // language hygiene
    "no-var": "warn",
    "prefer-const": "warn",
    eqeqeq: "warn",
    "prefer-template": "warn",
    "typescript/consistent-type-imports": "warn",
    "typescript/ban-ts-comment": "warn",
    "unicorn/prefer-node-protocol": "warn",
    "unicorn/throw-new-error": "warn",
    // async + import (only what enabled categories do not cover)
    "typescript/no-misused-promises": "warn",
    "promise/no-return-in-finally": "warn",
    "promise/param-names": "warn",
    "import/no-duplicates": "warn",
    "import/no-mutable-exports": "warn",
    "import/no-cycle": "warn",
    // nursery gems
    "no-useless-assignment": "warn",
    "typescript/prefer-optional-chain": "warn",
    "import/export": "warn",
  },
  ignorePatterns: [
    "contracts/**",
    "dist/**",
    ".output/**",
    ".wrangler/**",
    ".tanstack/**",
    ".scratch/**",
    "docs/**",
    "src/routeTree.gen.ts",
    "worker-configuration.d.ts",
  ],
});
