import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig(({ mode }) => {
  // Copies `.env` into the server's process.env, so `npm run dev` picks up the
  // KNOCK_* keys. Production reads them from the host's environment instead.
  Object.assign(process.env, loadEnv(mode, process.cwd(), ""));

  return {
    plugins: [tailwindcss(), reactRouter(), tsconfigPaths()],
  };
});
