#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, "..");
const workspaceRoot = resolve(projectRoot, "..");
const source = resolve(workspaceRoot, "anify-codex");
const destination = resolve(projectRoot, "vendor/anify-codex");
const shellMarketplace = resolve(projectRoot, "marketplace/.agents/plugins/marketplace.json");
const SHELL_EXCLUDED_PLUGINS = new Set(["anify-installer"]);
const SHELL_PLUGIN_PATHS = new Map([
  ["anify-gm", "."],
  ["anify-lynn", "./plugins/anify-lynn"],
  ["anify-thera", "./plugins/anify-thera"],
  ["anify-lyra", "./plugins/anify-lyra"],
]);
const VENDORED_TOP_LEVEL = new Set([
  ".codex-plugin",
  ".mcp.json",
  "assets",
  "plugins",
  "shared",
  "skills",
]);

if (!existsSync(source)) {
  throw new Error(`Missing sibling plugin project: ${source}`);
}

rmSync(destination, { recursive: true, force: true });
mkdirSync(destination, { recursive: true });
cpSync(source, destination, {
  recursive: true,
  filter: shouldVendor,
});

writeShellMarketplace(source, shellMarketplace);

console.log(`Vendored ${source} -> ${destination}`);

function shouldVendor(path) {
  if (path === source) return true;
  const relativePath = relative(source, path).replaceAll("\\", "/");
  const topLevel = relativePath.split("/", 1)[0];
  if (!VENDORED_TOP_LEVEL.has(topLevel)) return false;
  if (relativePath === "plugins/anify-installer" || relativePath.startsWith("plugins/anify-installer/")) {
    return false;
  }
  return !relativePath.includes("/__pycache__/")
    && !relativePath.endsWith("/__pycache__")
    && !relativePath.endsWith(".pyc");
}

function writeShellMarketplace(sourceRoot, outputPath) {
  const sourcePath = join(sourceRoot, ".agents", "plugins", "marketplace.json");
  const sourceManifest = JSON.parse(readFileSync(sourcePath, "utf8"));
  const plugins = Array.isArray(sourceManifest.plugins)
    ? sourceManifest.plugins.filter((plugin) => !SHELL_EXCLUDED_PLUGINS.has(plugin?.name))
    : [];
  const shellManifest = {
    name: "anify-local",
    interface: sourceManifest.interface,
    plugins: plugins.map((plugin) => ({
      ...plugin,
      source: {
        source: "local",
        path: shellPluginPath(plugin?.name),
      },
    })),
  };
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, `${JSON.stringify(shellManifest, null, 2)}\n`);
}

function shellPluginPath(pluginName) {
  const relativePath = SHELL_PLUGIN_PATHS.get(pluginName);
  if (!relativePath) {
    throw new Error(`Missing shell plugin path for ${String(pluginName)}.`);
  }
  return relativePath === "."
    ? "./plugins/anify-codex"
    : `./plugins/anify-codex/${relativePath.replace(/^\.\//, "")}`;
}
