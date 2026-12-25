import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "node",
    environment: "node",
    include: ["tests/**/*.test.ts"],
    exclude: ["tests/worker-runtime/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: [
        "src/core/**/*.ts",
        "src/server/**/*.ts",
        "src/shared/**/*.ts",
        "src/worker/**/*.ts",
      ],
      reporter: ["text", "html", "json"],
      reportsDirectory: "coverage",
      thresholds: {
        statements: 88,
        branches: 80,
        functions: 94,
        lines: 89,
      },
    },
  },
});
