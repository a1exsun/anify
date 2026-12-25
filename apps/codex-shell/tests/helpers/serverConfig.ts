import { serverConfigFromEnv, type ServerConfig } from "../../src/server/config.js";

/** The settings that the server cannot start without. */
export const SERVER_ENV = {
  ANIFY_ENGINE_MCP_URL: "https://engine.test/mcp",
  ANIFY_CODEX_SHELL_INTERNAL_TOKEN: "internal-test-token-0123456789abcdef",
};

export function serverConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  return { ...serverConfigFromEnv({ ...SERVER_ENV, ANIFY_CODEX_HOME: "/tmp/codex" }), ...overrides };
}
