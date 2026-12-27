import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));

describe("Shell packaging", () => {
  it("lists plugins that the image contains and that log in with each request", () => {
    const { plugins } = readJson("marketplace/.agents/plugins/marketplace.json");
    expect(plugins.map(({ name }: { name: string }) => name)).toEqual(["anify-gm"]);
    for (const { name, source, policy } of plugins) {
      expect(readJson(`${source.path}/.codex-plugin/plugin.json`).name).toBe(name);
      expect(policy.authentication).toBe("ON_USE");
    }
  });

  it("keeps the Anify-GM manifest within the native Codex limit of three prompts", () => {
    expect(readJson("plugins/anify-codex/.codex-plugin/plugin.json").interface.defaultPrompt.length).toBeLessThanOrEqual(3);
  });

  it("connects the plugin to Engine without a static bearer token", () => {
    const { anify } = readJson("plugins/anify-codex/.mcp.json").mcpServers;
    expect(anify.url).toBeTruthy();
    expect(anify.bearer_token_env_var).toBeUndefined();
  });

  it("ships skills that load the published instructions instead of carrying an old copy", () => {
    for (const skill of ["anify-gm-adventure", "anify-character-chat"]) {
      const content = readFileSync(`plugins/anify-codex/skills/${skill}/SKILL.md`, "utf8");
      expect(content).toContain("anify_prompt_get");
      expect(content.length).toBeLessThan(1500);
    }
  });
});
