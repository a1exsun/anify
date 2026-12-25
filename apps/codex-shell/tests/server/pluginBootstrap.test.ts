import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { ServerConfig } from "../../src/server/config.js";
import { inspectPluginState, resolvePluginContext } from "../../src/server/pluginBootstrap.js";

describe("pluginBootstrap", () => {
  it("inspects marketplace state and resolves requested plugin contexts", async () => {
    const dir = await mkdtemp(join(tmpdir(), "codex-shell-plugin-state-"));
    const marketplaceRoot = join(dir, "marketplace");
    const codexHome = join(dir, "codex-home");
    await writeMarketplace(marketplaceRoot);
    await mkdir(codexHome, { recursive: true });
    vi.stubEnv("ANIFY_MARKETPLACE_ROOT", marketplaceRoot);

    try {
      expect(inspectPluginState(testConfig(codexHome))).toMatchObject({
        marketplaceRoot,
        marketplaceName: "anify-local",
        availablePlugins: ["anify-gm", "anify-lynn"],
        mcpUrl: "http://127.0.0.1:18787/mcp",
      });
      expect(resolvePluginContext(["anify-lynn", "anify-gm"])).toEqual({
        key: "anify-gm+anify-lynn",
        plugins: ["anify-gm", "anify-lynn"],
        skills: [
          "anify-gm:anify-gm-adventure",
        ],
      });
      expect(resolvePluginContext(["anify-lynn"]).skills).toEqual([
        "anify-lynn:anify-character-chat", "anify-lynn:anify-lynn-persona",
      ]);
      expect(() => resolvePluginContext(["anify-unknown"])).toThrow(/Unknown plugin/);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("does not fall back when the configured marketplace root is missing", async () => {
    const dir = await mkdtemp(join(tmpdir(), "codex-shell-missing-marketplace-"));
    vi.stubEnv("ANIFY_MARKETPLACE_ROOT", join(dir, "missing"));

    try {
      expect(inspectPluginState(testConfig(join(dir, "codex-home")))).toEqual({
        availablePlugins: [],
      });
      expect(() => resolvePluginContext(["anify-gm"])).toThrow(/No Anify plugins are available/u);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

async function writeMarketplace(root: string): Promise<void> {
  await mkdir(join(root, ".agents", "plugins"), { recursive: true });
  await writeFile(
    join(root, ".agents", "plugins", "marketplace.json"),
    JSON.stringify({
      name: "anify-local",
      plugins: [
        { name: "anify-gm", source: { source: "local", path: "./plugins/anify-codex" } },
        { name: "anify-lynn", source: { source: "local", path: "./plugins/anify-codex/plugins/anify-lynn" } },
      ],
    }),
  );
}

function testConfig(codexHome: string): ServerConfig {
  return {
    host: "127.0.0.1",
    port: 28787,
    firebaseProjectId: "demo-project",
    codexHome,
    runTimeoutMs: 1000,
    engineMcpUrl: "http://127.0.0.1:18787/mcp",
    internalToken: "internal-test-token-0123456789abcdef",
    snapshotMaxBytes: 16 * 1024 * 1024,
    sandboxMode: "workspace-write",
    networkAccessEnabled: true,
  };
}
