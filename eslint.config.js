import tseslint from "typescript-eslint";

// Only the rules CODING_STANDARDS.md would otherwise ask a reviewer to check.
// Unused names are caught by tsc (noUnusedLocals), not here.
export default tseslint.config(
  {
    ignores: ["build/**", ".react-router/**", "node_modules/**", "drizzle/**"],
  },
  {
    files: ["app/**/*.{ts,tsx}", "scripts/**/*.ts"],
    extends: [tseslint.configs.base],
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
    },
  }
);
