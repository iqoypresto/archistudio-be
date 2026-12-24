import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // Unit tests must never inherit an operational database URL from .env.
    env: { DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:1/isolated_unit_tests", DIRECT_URL: "postgresql://postgres:postgres@127.0.0.1:1/isolated_unit_tests" },
    include: ["tests/**/*.test.ts"],
    clearMocks: true,
    setupFiles: ["./tests/setup.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      reporter: ["text", "html", "json"],
    },
  },
});
