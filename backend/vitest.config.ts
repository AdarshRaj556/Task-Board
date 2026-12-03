import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globalSetup: ["./tests/globalSetup.ts"],
    fileParallelism: false,
    testTimeout: 20000,
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL || "postgresql://postgres:postgres@localhost:5434/taskboard_test",
      DATABASE_URL_UNPOOLED: process.env.TEST_DATABASE_URL || "postgresql://postgres:postgres@localhost:5434/taskboard_test",
      JWT_SECRET_KEYS: "test-access-secret",
      JWT_REFRESH_KEYS: "test-refresh-secret",
    },
  },
});
