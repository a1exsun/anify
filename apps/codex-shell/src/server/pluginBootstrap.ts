import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createPluginContext, type PluginContext } from "../shared/pluginContext.js";

export type PluginRuntimeState = {
  availablePlugins: string[];
};

export function inspectPluginState(): PluginRuntimeState {
  return { availablePlugins: readMarketplacePlugins() };
}

export function resolvePluginContext(rawPlugins: unknown): PluginContext {
  return createPluginContext(rawPlugins, readMarketplacePlugins());
}

function readMarketplacePlugins(): string[] {
  const root = process.env.ANIFY_MARKETPLACE_ROOT?.trim() || "/opt/anify";
  const path = join(root, ".agents", "plugins", "marketplace.json");
  if (!existsSync(path)) {
    return [];
  }
  const marketplace = JSON.parse(readFileSync(path, "utf8")) as { plugins?: Array<{ name?: unknown }> };
  return (marketplace.plugins ?? []).flatMap(({ name }) =>
    typeof name === "string" && name.trim() !== "" ? [name.trim()] : []
  );
}
