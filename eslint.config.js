import js from "@eslint/js";
import a11y from "eslint-plugin-jsx-a11y";
import hooks from "eslint-plugin-react-hooks";
import globals from "globals";
import ts from "typescript-eslint";

export default ts.config(
  { ignores: ["dist", "playwright-report", "test-results"] },
  js.configs.recommended, ...ts.configs.recommended, hooks.configs.flat.recommended, a11y.flatConfigs.recommended,
  { languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      "no-eval": "error", "no-new-func": "error", "no-implied-eval": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "jsx-a11y/label-has-associated-control": ["error", { assert: "either", depth: 3 }],
    } },
  { files: ["src/domain/**", "src/kql/**"], rules: { "no-restricted-imports": ["error", { patterns: ["react*", "**/ui/*", "**/features/*", "**/app/*", "dexie", "zustand"] }], "no-restricted-globals": ["error", "window", "document", "localStorage", "fetch"] } },
);
