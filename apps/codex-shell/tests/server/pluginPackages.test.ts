import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it, vi } from "vitest";

import { buildPluginPackages, plugins, targets } from "../../scripts/build-plugin-packages.ts";

const projectRoot = fileURLToPath(new URL("../../", import.meta.url));
const output = mkdtempSync(join(tmpdir(), "anify-plugins-"));
const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));

afterAll(() => rmSync(output, { recursive: true }));
vi.stubEnv("WORKERS_SUBDOMAIN", "example");

describe.each([
  ["preview", join(projectRoot, "plugins/marketplaces/preview"), "https://anify-web-preview.example.workers.dev/mcp"],
  ["production", join(projectRoot, "../.."), "https://anify.ai/mcp"],
] as const)("%s plugin packages", (target, marketplaceRoot, mcpUrl) => {
  const { tag, docs } = targets[target];

  it("are complete, point at the target and carry its dist-tag", () => {
    buildPluginPackages(target, output);
    for (const { name, source, character } of plugins) {
      const folder = join(output, name);
      const manifest = readJson(join(folder, ".codex-plugin/plugin.json"));
      const npm = readJson(join(folder, "package.json"));

      expect(manifest.name).toBe(name);
      expect(manifest.version).toMatch(new RegExp(`^\\d+\\.\\d+\\.\\d+-${target}\\.t\\d{14}$`));
      expect(npm).toMatchObject({ name: `@oiy-ai/${name}`, version: manifest.version, publishConfig: { access: "public", tag } });
      expect(npm.files).toEqual([".codex-plugin", ".mcp.json", "assets", "skills"]);
      expect([npm.license, manifest.license]).toEqual(Array(2).fill("SEE LICENSE IN LICENSE"));
      expect(readFileSync(join(folder, "LICENSE"), "utf8")).toBe(readFileSync(join(projectRoot, "../../LICENSE"), "utf8"));
      expect(readFileSync(join(folder, "assets/ASSETS-LICENSE.md"), "utf8")).toContain("All rights reserved.");
      expect(existsSync(join(projectRoot, "../..", npm.repository.directory, ".codex-plugin/plugin.json"))).toBe(true);
      expect(readJson(join(folder, ".mcp.json")).mcpServers.anify).toEqual({
        ...readJson(join(projectRoot, "plugins", source, ".mcp.json")).mcpServers.anify,
        url: mcpUrl,
      });
      for (const path of [manifest.interface.composerIcon, manifest.interface.logo]) expect(existsSync(join(folder, path))).toBe(true);
      expect(existsSync(join(folder, "skills/anify-character-chat/SKILL.md"))).toBe(character);
    }
  });

  it("explain on their npm page how to install them from the marketplace of the target", () => {
    buildPluginPackages(target, output);
    const marketplace = readJson(join(marketplaceRoot, ".agents/plugins/marketplace.json")).name;
    for (const { name, zh } of plugins) {
      const readme = readFileSync(join(output, name, "README.md"), "utf8");
      expect(readme).not.toMatch(/\{\{|undefined/);
      for (const part of [`# @oiy-ai/${name}\n`, zh, "https://github.com/a1exsun/anify)", "assets/ASSETS-LICENSE.md"]) expect(readme).toContain(part);
      expect(readme.split(`(${docs})`)).toHaveLength(3);

      const commands = /```bash\n(.*?)\n```/s.exec(readme)![1]!.split("\n");
      expect(commands.at(-1)).toBe("codex mcp login anify");
      expect(commands.filter((command) => command.startsWith("codex plugin add "))).toEqual(
        ["anify-installer", name === "anify-installer" ? "anify-gm" : name].map((plugin) => `codex plugin add ${plugin}@${marketplace}`),
      );
      // The repository itself is the production marketplace; the other one is a folder of the clone.
      const source = commands.find((command) => command.startsWith("codex plugin marketplace add "))!.split(" ").at(-1)!;
      expect(join(projectRoot, "../..", source.replace(/^(a1exsun|\.)\/anify/, ""), ".")).toBe(join(marketplaceRoot, "."));
    }
    // The link leads to a heading that exists.
    expect(docs.split("#")[1]).toBe("plugin-packages-on-npm");
    expect(readFileSync(join(projectRoot, "README.md"), "utf8")).toContain("\n## Plugin packages on npm\n");
  });

  it("are all listed in the marketplace under the same dist-tag", () => {
    const { plugins: listed } = readJson(join(marketplaceRoot, ".agents/plugins/marketplace.json"));
    expect(listed.map((plugin: { name: string; source: unknown }) => [plugin.name, plugin.source])).toEqual(
      plugins.map(({ name }) => [name, { source: "npm", package: `@oiy-ai/${name}`, version: tag }]),
    );
  });
});
