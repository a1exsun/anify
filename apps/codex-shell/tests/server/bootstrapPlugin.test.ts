import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { annotateScenario } from "../helpers/scenario.js";

const execFileAsync = promisify(execFile);

describe("bootstrap-codex-plugin", () => {
  it("[SERVER-PLUGIN-001] installs plugins through fake codex without materializing OAuth auth", async () => {
    await annotateScenario("SERVER-PLUGIN-001");
    const dir = await mkdtemp(join(tmpdir(), "codex-bootstrap-test-"));
    const binDir = join(dir, "bin");
    const codexHome = join(dir, "codex-home");
    const callsFile = join(dir, "calls.log");
    const marketplaceRoot = join(dir, "marketplace");
    await writeMarketplaceManifest(marketplaceRoot);
    await writeFakeCodex(binDir, callsFile);

    await execFileAsync("node", ["scripts/bootstrap-codex-plugin.mjs"], {
      env: {
        ...process.env,
        PATH: `${binDir}:${process.env.PATH ?? ""}`,
        ANIFY_CODEX_HOME: codexHome,
        ANIFY_MARKETPLACE_ROOT: marketplaceRoot,
        OPENAI_CODEX_OAUTH_JSON_BASE64: Buffer.from("{\"auth_mode\":\"chatgpt\"}").toString("base64"),
      },
    });

    await expect(readFile(join(codexHome, "auth.json"), "utf8")).rejects.toThrow();
    const calls = await readFile(callsFile, "utf8");
    expect(calls).toContain(`plugin marketplace add ${marketplaceRoot}`);
    expect(calls).toContain("plugin remove anify-gm@anify-local");
    expect(calls).toContain("plugin add anify-gm@anify-local");
    expect(calls).toContain("plugin remove anify-lynn@anify-local");
    expect(calls).toContain("plugin add anify-lynn@anify-local");
  });

  it("fails instead of masking a plugin refresh error", async () => {
    const dir = await mkdtemp(join(tmpdir(), "codex-bootstrap-failure-test-"));
    const binDir = join(dir, "bin");
    const codexHome = join(dir, "codex-home");
    const callsFile = join(dir, "calls.log");
    const marketplaceRoot = join(dir, "marketplace");
    await writeMarketplaceManifest(marketplaceRoot);
    await writeFakeCodex(binDir, callsFile, "plugin remove anify-gm@anify-local");

    await expect(
      execFileAsync("node", ["scripts/bootstrap-codex-plugin.mjs"], {
        env: {
          ...process.env,
          PATH: `${binDir}:${process.env.PATH ?? ""}`,
          ANIFY_CODEX_HOME: codexHome,
          ANIFY_MARKETPLACE_ROOT: marketplaceRoot,
        },
      }),
    ).rejects.toMatchObject({
      stderr: expect.stringContaining("simulated plugin failure"),
    });
  });
});

async function writeFakeCodex(binDir: string, callsFile: string, failingCall?: string): Promise<void> {
  await mkdir(binDir, { recursive: true });
  await writeFile(
    join(binDir, "codex"),
    [
      "#!/bin/sh",
      `mkdir -p ${JSON.stringify(binDir)} >/dev/null 2>&1`,
      `echo "$*" >> ${JSON.stringify(callsFile)}`,
      ...(failingCall
        ? [
            `if [ "$*" = ${JSON.stringify(failingCall)} ]; then`,
            "  echo 'simulated plugin failure' >&2",
            "  exit 41",
            "fi",
          ]
        : []),
      "echo '{}'",
    ].join("\n"),
  );
  chmodSync(join(binDir, "codex"), 0o755);
}

async function writeMarketplaceManifest(root: string): Promise<void> {
  await mkdir(join(root, ".agents", "plugins"), { recursive: true });
  await writeFile(
    join(root, ".agents", "plugins", "marketplace.json"),
    JSON.stringify({
      name: "anify-local",
      plugins: [{ name: "anify-gm" }, { name: "anify-lynn" }],
    }),
  );
}
