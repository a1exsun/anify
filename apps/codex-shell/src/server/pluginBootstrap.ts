import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ServerConfig } from "./config.js";
import { createPluginContext, type PluginContext } from "../shared/pluginContext.js";

export type PluginRuntimeState = {
  marketplaceRoot?: string;
  marketplaceName?: string;
  availablePlugins: string[];
  mcpUrl?: string;
};

type MarketplacePlugin = {
  name: string;
};

type MarketplaceState = {
  root: string;
  name: string;
  plugins: MarketplacePlugin[];
};

export function inspectPluginState(config: ServerConfig): PluginRuntimeState {
  const marketplace = readMarketplaceState();
  const state: PluginRuntimeState = {
    availablePlugins: marketplace?.plugins.map((plugin) => plugin.name) ?? [],
  };
  if (marketplace) {
    state.marketplaceRoot = marketplace.root;
    state.marketplaceName = marketplace.name;
    state.mcpUrl = config.engineMcpUrl;
  }
  return state;
}

export function resolvePluginContext(rawPlugins: unknown): PluginContext {
  const marketplace = readMarketplaceState();
  return createPluginContext(rawPlugins, marketplace?.plugins.map((plugin) => plugin.name) ?? []);
}

function readMarketplaceState(): MarketplaceState | null {
  const root = process.env.ANIFY_MARKETPLACE_ROOT?.trim() || "/opt/anify";
  const path = join(root, ".agents", "plugins", "marketplace.json");
  if (!existsSync(path)) {
    return null;
  }
  const marketplace = JSON.parse(readFileSync(path, "utf8")) as {
    name?: unknown;
    plugins?: Array<{ name?: unknown; source?: { path?: unknown } }>;
  };
  const name = typeof marketplace.name === "string" ? marketplace.name : "";
  const plugins = (marketplace.plugins ?? [])
    .map((plugin) => {
      if (typeof plugin.name !== "string" || plugin.name.trim() === "") {
        return null;
      }
      return { name: plugin.name.trim() };
    })
    .filter((plugin): plugin is MarketplacePlugin => plugin !== null);
  return { root, name, plugins };
}
