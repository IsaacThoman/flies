import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/dist", "**/build", "**/node_modules", "**/generated", "apps/tvos/www", "apps/ios/www", "packages/brain/data"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  // A base class's hook names what overrides receive, though it uses none of it.
  { rules: { "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }] } },
  {
    files: ["apps/web/src/**/*.ts", "packages/{fly,world,body,ui,contracts,net}/src/**/*.ts"],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ["packages/brain/**/*.ts", "apps/server/**/*.ts", "scripts/**/*.ts", "**/tests/**/*.ts", "**/*.test.ts", "**/vite.config.ts"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
);
