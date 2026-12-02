// Mechanical coding standards. Judgement calls live in CODING_STANDARDS.md
// for the review agent. Existing violations are in eslint-suppressions.json;
// fix one, then run `npx eslint . --prune-suppressions`.
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "build/",
      ".react-router/",
      "drizzle/",
      "knock/",
      ".agents/",
      ".claude/",
      ".sandcastle/",
      "_internal/",
    ],
  },
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: { parser: tseslint.parser },
    plugins: { "@typescript-eslint": tseslint.plugin },
    linterOptions: { reportUnusedDisableDirectives: "error" },
    rules: {
      // Both switch the type checker off where you are least sure. Narrow
      // the value with a check, or fix the shape so you can name its type.
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
    },
  }
);
