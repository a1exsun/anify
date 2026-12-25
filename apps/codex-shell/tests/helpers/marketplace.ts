import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** A marketplace with the GM and one character, as the image contains it. */
export async function writeMarketplace(root: string): Promise<void> {
  await mkdir(join(root, ".agents/plugins"), { recursive: true });
  await writeFile(join(root, ".agents/plugins/marketplace.json"), JSON.stringify({
    name: "anify-local",
    plugins: [
      { name: "anify-gm", source: { source: "local", path: "./plugins/anify-codex" } },
      { name: "anify-lynn", source: { source: "local", path: "./plugins/anify-codex/plugins/anify-lynn" } },
    ],
  }));
}
