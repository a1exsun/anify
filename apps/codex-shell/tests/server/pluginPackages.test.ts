import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

import { buildPluginPackages, plugins, targets } from "../../scripts/build-plugin-packages.ts";

const projectRoot = fileURLToPath(new URL("../../", import.meta.url));
const output = mkdtempSync(join(tmpdir(), "anify-plugins-"));
const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));

afterAll(() => rmSync(output, { recursive: true }));

describe.each([
  ["preview", join(projectRoot, "plugins/marketplaces/preview")],
  ["production", join(projectRoot, "../..")],
] as const)("%s plugin packages", (target, marketplaceRoot) => {
  const { mcpUrl, tag } = targets[target];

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

  it("are all listed in the marketplace under the same dist-tag", () => {
    const { plugins: listed } = readJson(join(marketplaceRoot, ".agents/plugins/marketplace.json"));
    expect(listed.map((plugin: { name: string; source: unknown }) => [plugin.name, plugin.source])).toEqual(
      plugins.map(({ name }) => [name, { source: "npm", package: `@oiy-ai/${name}`, version: tag }]),
    );
  });
});
