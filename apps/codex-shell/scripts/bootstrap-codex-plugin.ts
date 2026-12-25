// Runs in the container, whose Node strips the types itself.
import { mkdirSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const codexHome = process.env.ANIFY_CODEX_HOME || "/home/codex/.codex";
const marketplaceRoot = process.env.ANIFY_MARKETPLACE_ROOT || "/opt/anify";
const pluginSelectors = marketplacePluginSelectors(marketplaceRoot);

mkdirSync(codexHome, { recursive: true });

function run(args: string[]): string {
  const result = spawnSync("codex", args, {
    env: {
      ...process.env,
      CODEX_HOME: codexHome,
    },
    encoding: "utf8",
  });
  if (result.status !== 0) {
    const details = [result.stdout, result.stderr].filter(Boolean).join("\n");
    throw new Error(`codex ${args.join(" ")} failed\n${details}`);
  }
  return result.stdout;
}

run(["plugin", "marketplace", "add", marketplaceRoot]);

for (const selector of pluginSelectors) {
  run(["plugin", "remove", selector]);
  run(["plugin", "add", selector]);
}

console.log(`Codex plugins ${pluginSelectors.join(", ")} installed in ${codexHome}`);
console.log(`Codex plugin bootstrap complete in ${codexHome}`);

function marketplacePluginSelectors(root: string): string[] {
  const marketplace = JSON.parse(readFileSync(join(root, ".agents", "plugins", "marketplace.json"), "utf8")) as { name?: unknown; plugins?: unknown };
  const marketplaceName = requiredString(marketplace.name, "marketplace name");
  const plugins: ({ name?: unknown } | null)[] = Array.isArray(marketplace.plugins) ? marketplace.plugins : [];
  if (plugins.length === 0) {
    throw new Error("Missing plugins in Anify marketplace manifest.");
  }
  return plugins.map((plugin, index) => {
    const pluginName = requiredString(plugin?.name, `plugin ${index + 1} name`);
    return `${pluginName}@${marketplaceName}`;
  });
}

function requiredString(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`Missing ${label} in Anify marketplace manifest.`);
  }
  return value;
}
