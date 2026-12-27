import { cloudflareTest } from "@cloudflare/vitest-pool-workers";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      main: "tests/worker-runtime/worker-fixture.ts",
      miniflare: {
        compatibilityDate: "2026-06-28",
        compatibilityFlags: ["nodejs_compat"],
        // src/index.ts registers the hosts of the gateway and of Engine while it loads.
        bindings: {
          ANIFY_ENGINE_MCP_URL: "https://engine.example/mcp",
          ANIFY_CODEX_RUN_DLQ_NAME: "anify-codex-shell-preview-runs-dlq",
          ANIFY_CODEX_SHELL_MODEL_GATEWAY_URL: "https://gateway.example",
          ANIFY_CODEX_SHELL_MODEL: "gateway-model",
        },
      },
    }),
  ],
  test: {
    name: "workers",
    include: ["tests/worker-runtime/**/*.test.ts"],
    coverage: {
      provider: "istanbul",
      include: ["src/index.ts"],
      reporter: ["text", "html", "json"],
      reportsDirectory: "coverage-worker",
      thresholds: {
        statements: 62,
        branches: 90,
        functions: 42,
        lines: 62,
      },
    },
  },
});
