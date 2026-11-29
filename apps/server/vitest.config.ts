import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "dotenv";
import { readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";

const root = path.dirname(fileURLToPath(import.meta.url));

// Dedicated test env. Set on process.env before `~/lib/env` loads, so these
// values win over any developer `.env` (dotenv never overrides set vars).
// Env validation stays on.
const testEnv = parse(readFileSync(path.join(root, ".env.test")));

export default defineConfig({
  resolve: {
    alias: { "~": path.join(root, "src") },
  },
  test: {
    env: { ...testEnv, NODE_ENV: "test" },
    // The unit project has no tests yet; later tickets add them.
    passWithNoTests: true,
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["src/**/*.test.ts", "test/**/*.test.ts"],
          exclude: ["**/*.int.test.ts", "**/node_modules/**"],
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          include: ["src/**/*.int.test.ts", "test/**/*.int.test.ts"],
          globalSetup: ["./test/global-setup.int.ts"],
          setupFiles: ["./test/setup.int.ts"],
          // Files share one database; Mastra creates its storage tables on
          // first use and races when several files boot the app at once.
          fileParallelism: false,
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
