import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig([
  {
    ignores: ["dist/**", "coverage/**", "node_modules/**"],
  },
  {
    files: ["src/**/*.ts", "tests/**/*.ts", "prisma/**/*.ts", "scripts/**/*.ts"],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: {
      globals: globals.node,
    },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
        },
      ],
    },
  },
  {
    files: ["scripts/**/*.cjs"],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  {
    files: ["tests/**/*.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
  {
    files: ["src/core/**/*.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: ["**/shared/**", "**/workspaces/**"] }] },
  },
  {
    files: ["src/shared/**/*.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: ["**/workspaces/**"] }] },
  },
  {
    files: ["src/workspaces/office/**/*.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: ["**/fields/**"] }] },
  },
  {
    files: ["src/workspaces/fields/supervisor/**/*.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: ["**/office/**", "**/site-manager/**"] }] },
  },
  {
    files: ["src/workspaces/fields/site-manager/**/*.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: ["**/office/**", "**/supervisor/**"] }] },
  },
]);
