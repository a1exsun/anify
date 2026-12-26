export type PluginContext = {
  key: string;
  plugins: string[];
  skills: string[];
};

/** The plugins of marketplace.json, for the Worker, which has no copy of that file. */
export const PLUGINS = ["anify-gm", "anify-lynn", "anify-thera", "anify-lyra"];

export function createPluginContext(rawPlugins: unknown, availablePluginIds: string[]): PluginContext {
  if (!Array.isArray(rawPlugins) || rawPlugins.length === 0) {
    throw new Error("plugins must be a non-empty array.");
  }

  const available = unique(availablePluginIds.map((plugin) => plugin.trim()).filter(Boolean));
  if (available.length === 0) {
    throw new Error("No Anify plugins are available in the shell marketplace.");
  }

  const requested = new Set<string>();
  for (const raw of rawPlugins) {
    if (typeof raw !== "string" || raw.trim() === "") {
      throw new Error("plugins must contain non-empty strings.");
    }
    const pluginId = normalizePluginId(raw);
    if (!available.includes(pluginId)) {
      throw new Error(`Unknown plugin '${raw}'. Available plugins: ${available.join(", ")}.`);
    }
    requested.add(pluginId);
  }

  const plugins = [...requested].sort(comparePluginIds);
  return {
    key: plugins.join("+"),
    plugins,
    // The GM orchestrates party reactions. Activating every character's chat
    // workflow here would also ask the model to run several independent turns.
    skills: plugins.includes("anify-gm")
      ? ["anify-gm:anify-gm-adventure"]
      : plugins.flatMap(skillsForPlugin),
  };
}

function normalizePluginId(input: string): string {
  const normalized = input.trim().toLowerCase();
  if (!/^anify-[a-z0-9][a-z0-9-]*$/.test(normalized)) {
    throw new Error(`Invalid plugin '${input}'.`);
  }
  return normalized;
}

function comparePluginIds(left: string, right: string): number {
  if (left === "anify-gm") {
    return right === "anify-gm" ? 0 : -1;
  }
  if (right === "anify-gm") {
    return 1;
  }
  return left < right ? -1 : left > right ? 1 : 0;
}

function skillsForPlugin(pluginId: string): string[] {
  const slug = pluginId.slice("anify-".length);
  return [`${pluginId}:anify-character-chat`, `${pluginId}:anify-${slug}-persona`];
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}
