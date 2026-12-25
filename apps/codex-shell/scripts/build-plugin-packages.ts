// Builds the npm packages of the Codex plugins in dist/plugins. Usage: node scripts/build-plugin-packages.ts <preview|production>
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const pluginRoot = fileURLToPath(new URL("../plugins", import.meta.url));
const license = fileURLToPath(new URL("../../../LICENSE", import.meta.url));
const sharedSkills = "anify-codex/shared/anify-character/skills";
const files = [".codex-plugin", ".mcp.json", "assets", "skills"];

export const targets = {
  preview: { mcpUrl: "https://anify-web-preview.xsun.workers.dev/mcp", tag: "preview" },
  production: { mcpUrl: "https://anify.ai/mcp", tag: "latest" },
};

export const plugins = [
  { name: "anify-installer", source: "anify-installer", character: false },
  { name: "anify-gm", source: "anify-codex", character: false },
  { name: "anify-lynn", source: "anify-codex/plugins/anify-lynn", character: true },
  { name: "anify-thera", source: "anify-codex/plugins/anify-thera", character: true },
  { name: "anify-lyra", source: "anify-codex/plugins/anify-lyra", character: true },
];

const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const writeJson = (path: string, value: unknown) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);

export function buildPluginPackages(target: keyof typeof targets, output: string): void {
  const { mcpUrl, tag } = targets[target];
  // The letter sorts these versions after the run numbers, such as 37-1, that the previous repository published.
  const build = `t${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}`;
  rmSync(output, { recursive: true, force: true });

  for (const { name, source, character } of plugins) {
    const folder = join(output, name);
    for (const file of files) cpSync(join(pluginRoot, source, file), join(folder, file), { recursive: true });
    cpSync(license, join(folder, "LICENSE"));
    cpSync(join(pluginRoot, "ASSETS-LICENSE.md"), join(folder, "assets/ASSETS-LICENSE.md"));
    if (character) cpSync(join(pluginRoot, sharedSkills), join(folder, "skills"), { recursive: true });

    const manifest = readJson(join(folder, ".codex-plugin/plugin.json"));
    manifest.version = `${manifest.version.split(/[-+]/)[0]}-${target}.${build}`;
    writeJson(join(folder, ".codex-plugin/plugin.json"), manifest);

    const mcp = readJson(join(folder, ".mcp.json"));
    mcp.mcpServers.anify.url = mcpUrl;
    writeJson(join(folder, ".mcp.json"), mcp);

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
