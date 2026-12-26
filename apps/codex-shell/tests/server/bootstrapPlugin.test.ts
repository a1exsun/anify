import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { writeMarketplace } from "../helpers/marketplace.js";

const execFileAsync = promisify(execFile);
const homes: string[] = [];
afterEach(async () => { await Promise.all(homes.splice(0).map((home) => rm(home, { recursive: true, force: true }))); });

describe("bootstrap-codex-plugin", () => {
  it("installs plugins through fake codex without materializing OAuth auth", async () => {
    const { home, calls } = await bootstrap();
    await expect(readFile(join(home, "codex-home/auth.json"), "utf8")).rejects.toThrow();
    expect(await calls()).toEqual([
      `plugin marketplace add ${home}`,
      ...["anify-gm", "anify-lynn"].flatMap((name) => [`plugin remove ${name}@anify-local`, `plugin add ${name}@anify-local`]),
    ]);
  });

  it("fails instead of masking a plugin refresh error", async () => {
    await expect(bootstrap("plugin remove anify-gm@anify-local")).rejects.toMatchObject({
      stderr: expect.stringContaining("simulated plugin failure"),
    });
  });
});

/** Runs the script with a codex that only writes down its arguments in the home it is given, as the real one would change that home. */
async function bootstrap(failingCall = "none") {
  const home = await mkdtemp(join(tmpdir(), "codex-bootstrap-test-"));
  homes.push(home);
  await writeMarketplace(home);
  await mkdir(join(home, "bin"));
  await writeFile(join(home, "bin/codex"), `#!/bin/sh
echo "$*" >> "$CODEX_HOME/calls.log"
if [ "$*" = "${failingCall}" ]; then echo "simulated plugin failure" >&2; exit 41; fi
`);
  await chmod(join(home, "bin/codex"), 0o755);
  await execFileAsync("node", ["scripts/bootstrap-codex-plugin.ts"], {
    env: {
      ...process.env,
      PATH: `${join(home, "bin")}:${process.env.PATH ?? ""}`,
      ANIFY_CODEX_HOME: join(home, "codex-home"),
      ANIFY_MARKETPLACE_ROOT: home,
      OPENAI_CODEX_OAUTH_JSON_BASE64: Buffer.from("{\"auth_mode\":\"chatgpt\"}").toString("base64"),
    },
  });
  return { home, calls: async () => (await readFile(join(home, "codex-home/calls.log"), "utf8")).trim().split("\n") };
}
