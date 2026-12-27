// Builds the npm packages of the Codex plugins in dist/plugins. Usage: node scripts/build-plugin-packages.ts <preview|production>
// preview needs the environment variable WORKERS_SUBDOMAIN.
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { fillConfig } from "../../../scripts/fill-config.ts";

const pluginRoot = fileURLToPath(new URL("../plugins", import.meta.url));
const license = fileURLToPath(new URL("../../../LICENSE", import.meta.url));
const sharedSkills = "anify-codex/shared/anify-character/skills";
const files = [".codex-plugin", ".mcp.json", "assets", "skills"];

export const targets = {
  preview: {
    mcpUrl: "https://anify-web-preview.${WORKERS_SUBDOMAIN}.workers.dev/mcp",
    tag: "preview",
    marketplaceName: "anify-codex-preview",
    // Codex finds a marketplace only at the root of a repository or folder, so this one needs a clone.
    marketplace: "git clone https://github.com/a1exsun/anify.git\ncodex plugin marketplace add ./anify/apps/codex-shell/plugins/marketplaces/preview",
    docs: "https://github.com/a1exsun/anify/blob/preview/apps/codex-shell/README.md#plugin-packages-on-npm",
  },
  production: {
    mcpUrl: "https://anify.ai/mcp",
    tag: "latest",
    marketplaceName: "anify-codex",
    marketplace: "codex plugin marketplace add a1exsun/anify",
    // The default branch, from which Codex reads this marketplace.
    docs: "https://github.com/a1exsun/anify/blob/HEAD/apps/codex-shell/README.md#plugin-packages-on-npm",
  },
};

export const plugins = [
  { name: "anify-installer", source: "anify-installer", character: false, zh: "让 Codex 连接 Anify，并建立你的第一个云端存档。" },
  { name: "anify-gm", source: "anify-codex", character: false, zh: "在 Codex 里玩 Anify 冒险，由 GM 主持，存档与网页版共用。" },
  { name: "anify-lynn", source: "anify-codex/plugins/anify-lynn", character: true, zh: "和 Lynn Tale 聊天，她会长期记住你说过的话。" },
  { name: "anify-thera", source: "anify-codex/plugins/anify-thera", character: true, zh: "和 Thera Valeria 聊天，她会长期记住你说过的话。" },
  { name: "anify-lyra", source: "anify-codex/plugins/anify-lyra", character: true, zh: "和 Lyra Oravia 聊天，她会长期记住你说过的话。" },
];

const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const writeJson = (path: string, value: unknown) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);

export function buildPluginPackages(target: keyof typeof targets, output: string): void {
  const { mcpUrl, tag, marketplaceName, marketplace, docs } = targets[target];
  // The letter sorts these versions after the run numbers, such as 37-1, that the previous repository published.
  const build = `t${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}`;
  rmSync(output, { recursive: true, force: true });

  for (const { name, source, character, zh } of plugins) {
    const folder = join(output, name);
    for (const file of files) cpSync(join(pluginRoot, source, file), join(folder, file), { recursive: true });
    cpSync(license, join(folder, "LICENSE"));
    cpSync(join(pluginRoot, "ASSETS-LICENSE.md"), join(folder, "assets/ASSETS-LICENSE.md"));
    if (character) cpSync(join(pluginRoot, sharedSkills), join(folder, "skills"), { recursive: true });

    const manifest = readJson(join(folder, ".codex-plugin/plugin.json"));
    manifest.version = `${manifest.version.split(/[-+]/)[0]}-${target}.${build}`;
    writeJson(join(folder, ".codex-plugin/plugin.json"), manifest);

    const mcp = readJson(join(folder, ".mcp.json"));
    mcp.mcpServers.anify.url = fillConfig(mcpUrl, process.env);
    writeJson(join(folder, ".mcp.json"), mcp);

    // The installer and one more plugin are the least a player needs.
    const other = name === "anify-installer" ? "anify-gm" : name;
    const text: Record<string, string> = { name: `@oiy-ai/${name}`, en: manifest.description, zh, other, marketplaceName, marketplace, docs };
    writeFileSync(join(folder, "README.md"), readFileSync(join(pluginRoot, "PACKAGE-README.md"), "utf8")
      .replace(/\{\{(\w+)\}\}/g, (_, key: string) => text[key]!));

    writeJson(join(folder, "package.json"), {
      name: `@oiy-ai/${name}`,
      version: manifest.version,
      description: manifest.description,
      license: manifest.license,
      repository: {
        type: "git",
        url: "git+https://github.com/a1exsun/anify.git",
        directory: `apps/codex-shell/plugins/${source}`,
      },
      files,
      publishConfig: { access: "public", tag },
    });
  }
}

if (import.meta.main) {
  const target = process.argv[2];
  if (target !== "preview" && target !== "production") throw new Error("The target must be preview or production.");
  buildPluginPackages(target, fileURLToPath(new URL("../dist/plugins", import.meta.url)));
}
