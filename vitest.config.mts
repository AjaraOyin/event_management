import { defineConfig } from "vitest/config";
import { existsSync } from "node:fs";
import path from "node:path";

// Load .env.local for tests (Node 21+ built-in, no dotenv needed)
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // RLS tests share one local database; run files one at a time
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
