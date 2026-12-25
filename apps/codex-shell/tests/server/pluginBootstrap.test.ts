import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inspectPluginState, resolvePluginContext } from "../../src/server/pluginBootstrap.js";
import { writeMarketplace } from "../helpers/marketplace.js";

describe("pluginBootstrap", () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "codex-shell-marketplace-"));
    vi.stubEnv("ANIFY_MARKETPLACE_ROOT", root);
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(root, { recursive: true, force: true });
  });

  it("inspects marketplace state and resolves requested plugin contexts", async () => {
    await writeMarketplace(root);
    expect(inspectPluginState()).toEqual({ availablePlugins: ["anify-gm", "anify-lynn"] });
    expect(resolvePluginContext(["anify-lynn", "anify-gm"])).toEqual({
      key: "anify-gm+anify-lynn",
      plugins: ["anify-gm", "anify-lynn"],
      skills: ["anify-gm:anify-gm-adventure"],
    });
    expect(resolvePluginContext(["anify-lynn"]).skills).toEqual(["anify-lynn:anify-character-chat", "anify-lynn:anify-lynn-persona"]);
    expect(() => resolvePluginContext(["anify-unknown"])).toThrow(/Unknown plugin/u);
  });

  it("does not fall back when the configured marketplace is missing", () => {
    expect(inspectPluginState()).toEqual({ availablePlugins: [] });
    expect(() => resolvePluginContext(["anify-gm"])).toThrow(/No Anify plugins are available/u);
  });
});
