import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PLUGINS } from "../../src/shared/pluginContext.js";

const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));

describe("Shell packaging", () => {
  it("lists plugins that the image contains and that log in with each request", () => {
    const { plugins } = readJson("marketplace/.agents/plugins/marketplace.json");
    expect(plugins.map(({ name }: { name: string }) => name)).toEqual(PLUGINS);
    for (const { name, source, policy } of plugins) {
      expect(readJson(`${source.path}/.codex-plugin/plugin.json`).name).toBe(name);
      expect(policy.authentication).toBe("ON_USE");
    }
  });

  it("keeps the Anify-GM manifest within the native Codex limit of three prompts", () => {
    expect(readJson("plugins/anify-codex/.codex-plugin/plugin.json").interface.defaultPrompt.length).toBeLessThanOrEqual(3);
  });

  it("connects every plugin to Engine without a static bearer token", () => {
    for (const path of [".", "plugins/anify-lynn", "plugins/anify-thera", "plugins/anify-lyra"]) {
      const { anify } = readJson(`plugins/anify-codex/${path}/.mcp.json`).mcpServers;
      expect(anify.url).toBeTruthy();
      expect(anify.bearer_token_env_var).toBeUndefined();
    }
  });

  it("ships skills that load the published instructions instead of carrying an old copy", () => {
    for (const skill of ["skills/anify-gm-adventure", "shared/anify-character/skills/anify-character-chat"]) {
      const content = readFileSync(`plugins/anify-codex/${skill}/SKILL.md`, "utf8");
      expect(content).toContain("anify_prompt_get");
      expect(content.length).toBeLessThan(1500);
    }
  });

  it("copies the shared chat skill into the character plugins of the image", () => {
    expect(readFileSync("Dockerfile", "utf8")).toContain("cp -R shared/anify-character/skills/.");
  });
});
