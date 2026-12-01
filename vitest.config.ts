import { loadEnv } from "vite";
import { defineConfig, configDefaults } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig(({ mode }) => {
  // The same `.env` the dev server sees. Tests still never reach Knock: the
  // setup file swaps its client for a fake.
  Object.assign(process.env, loadEnv(mode, process.cwd(), ""));

  return {
    plugins: [tsconfigPaths()],
    test: {
      globals: true,
      setupFiles: ["app/test/knock-setup.ts"],
      // Agent worktrees live under .claude/ and would otherwise be picked up.
      exclude: [...configDefaults.exclude, ".claude/**"],
    },
  };
});
