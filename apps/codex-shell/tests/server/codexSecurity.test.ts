import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CODEX_RUNTIME_FEATURES } from "../../src/server/codexRunner.js";

describe("Codex execution security", () => {
  it("enables container-scoped shell execution while keeping unrelated runtime tools disabled", () => {
    const args = Object.entries(CODEX_RUNTIME_FEATURES)
      .flatMap(([feature, enabled]) => ["--config", `features.${feature}=${enabled}`]);
    const output = execFileSync(
      resolve("node_modules/.bin/codex"),
      [...args, "features", "list"],
      {
        encoding: "utf8",
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          LANG: "C.UTF-8",
        },
      },
    );
    for (const [feature, enabled] of Object.entries(CODEX_RUNTIME_FEATURES)) {
      expect(output).toMatch(new RegExp(`^${feature}\\s+.*${enabled}$`, "mu"));
    }
  });

  it("keeps Container egress deny-by-default and its files out of the agent's reach", () => {
    const worker = readFileSync("src/index.ts", "utf8");
    const docker = readFileSync("Dockerfile", "utf8");

    expect(worker).toContain("enableInternet = false");
    // Interception needs all three: the setting, the exported proxy and its certificate in the image.
    expect(worker).toContain("interceptHttps = true");
    expect(worker).toContain("export { ContainerProxy }");
    expect(docker).toContain("cloudflare-containers-ca.crt");
    expect(docker).toContain("USER codex");
    expect(docker).toContain("chmod -R go-w /opt/anify /app");
  });

  it("holds a Queue message until its run ends", () => {
    expect(readFileSync("src/index.ts", "utf8")).not.toContain("waitUntil");
  });
});
