import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** A new home for the real Codex in the temporary directory. */
export async function createCodexHome(prefix: string): Promise<string> {
  const home = await mkdtemp(join(tmpdir(), prefix));
  await prepareCodexHome(home);
  return home;
}

/**
 * With plugins on, Codex clones the plugin catalog of OpenAI as it starts, and that git outlives it. Here git finds an
 * empty catalog in the home instead. Only refusing the address is not enough, because Codex would then download the
 * catalog from GitHub itself.
 */
export async function prepareCodexHome(home: string): Promise<void> {
  const catalog = join(home, "openai-plugins");
  await rm(catalog, { recursive: true, force: true });
  await mkdir(join(catalog, ".agents/plugins"), { recursive: true });
  await writeFile(join(catalog, ".agents/plugins/marketplace.json"), JSON.stringify({ name: "openai-curated", plugins: [] }));
  for (const args of [["init", "-q"], ["add", "."], ["-c", "user.name=test", "-c", "user.email=test@example.com", "commit", "-qm", "Empty catalog"]]) {
    execFileSync("git", args, { cwd: catalog, env: { PATH: process.env.PATH, HOME: home } });
  }
  await writeFile(join(home, ".gitconfig"), `[url "file://${catalog}"]\n\tinsteadOf = https://github.com/openai/plugins.git\n`);
}
