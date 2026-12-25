import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const projectRoot = fileURLToPath(new URL("../../", import.meta.url));

describe("Shell packaging", () => {
  it("excludes Anify Installer from the shell marketplace", async () => {
    const manifest = JSON.parse(
      await readFile(join(projectRoot, "marketplace/.agents/plugins/marketplace.json"), "utf8"),
    ) as {
      plugins: Array<{
        name: string;
        source: { source: string; path: string };
        policy?: { authentication?: string };
      }>;
    };

    expect(manifest.plugins.map((plugin) => plugin.name)).toEqual([
      "anify-gm",
      "anify-lynn",
      "anify-thera",
      "anify-lyra",
    ]);
    expect(manifest.plugins.every((plugin) => plugin.policy?.authentication === "ON_USE")).toBe(true);
    expect(manifest.plugins.map((plugin) => plugin.source)).toEqual([
      { source: "local", path: "./plugins/anify-codex" },
      { source: "local", path: "./plugins/anify-codex/plugins/anify-lynn" },
      { source: "local", path: "./plugins/anify-codex/plugins/anify-thera" },
      { source: "local", path: "./plugins/anify-codex/plugins/anify-lyra" },
    ]);
  });

  it("does not package a local Anify memory runtime in the container image", async () => {
    const dockerfile = await readFile(join(projectRoot, "Dockerfile"), "utf8");

    expect(dockerfile).not.toContain("python3-venv");
    expect(dockerfile).not.toContain("/home/codex/.codex/anify/runtime/python");
    expect(dockerfile).not.toContain("mem0ai");
  });

  it("vendors remote-memory plugins without local hooks or the client-only installer plugin", () => {
    expect(existsSync(join(projectRoot, "vendor/anify-codex/plugins/anify-installer"))).toBe(false);
    expect(
      existsSync(
        join(
          projectRoot,
          "vendor/anify-codex/plugins/anify-lynn/shared/anify-character/hooks/anify_memory_runtime.sh",
        ),
      ),
    ).toBe(false);
    expect(existsSync(join(projectRoot, "vendor/anify-codex/plugins/anify-lynn/hooks/hooks.json"))).toBe(false);
    for (const sourceOnlyPath of [".agents", ".github", "config", "dist", "marketplaces", "scripts", "tests"]) {
      expect(existsSync(join(projectRoot, "vendor/anify-codex", sourceOnlyPath))).toBe(false);
    }
  });

  it("keeps the vendored Anify-GM manifest within the native Codex prompt limit", async () => {
    const manifest = JSON.parse(
      await readFile(join(projectRoot, "vendor/anify-codex/.codex-plugin/plugin.json"), "utf8"),
    ) as { interface?: { defaultPrompt?: unknown[] } };
    const prompts = manifest.interface?.defaultPrompt;

    expect(prompts).toHaveLength(3);
    expect(prompts).toContain("和 Lynn 与 Lyra 一起开始一段新的 Anify 冒险。");
  });

  it("copies the current plugin source without a second MCP configuration path", async () => {
    const vendorScript = await readFile(join(projectRoot, "scripts/vendor-anify-plugin.mjs"), "utf8");
    expect(vendorScript).not.toContain("update_cachebuster");
    expect(vendorScript).not.toContain("spawnSync");
    expect(vendorScript).not.toContain("ANIFY_ENGINE_MCP_URL");

    for (const pluginPath of [".", "plugins/anify-lynn", "plugins/anify-thera", "plugins/anify-lyra"]) {
      const mcp = JSON.parse(
        await readFile(join(projectRoot, "vendor/anify-codex", pluginPath, ".mcp.json"), "utf8"),
      ) as { mcpServers: { anify: { bearer_token_env_var?: string; url: string } } };
      expect(mcp.mcpServers.anify.url).toBe("https://anify.ai/mcp");
      expect(mcp.mcpServers.anify.bearer_token_env_var).toBeUndefined();
    }
  });

  it("vendors only current-instruction entry points for GM and character runs", async () => {
    const gmContract = await readFile(
      join(projectRoot, "vendor/anify-codex/skills/anify-gm-adventure/SKILL.md"),
      "utf8",
    );
    const characterContract = await readFile(
      join(
        projectRoot,
        "vendor/anify-codex/shared/anify-character/skills/anify-character-chat/SKILL.md",
      ),
      "utf8",
    );

    for (const content of [gmContract, characterContract]) {
      expect(content).toContain("anify_prompt_get");
      expect(content).toContain("including resumed conversations");
      expect(content).toContain("Do not use a cached earlier version");
      expect(content.length).toBeLessThan(1500);
    }

  });
});
