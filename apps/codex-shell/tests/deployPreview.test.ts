import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("preview deployment", () => {
  it("deploys the private preview service from the preview branch after checks and tests", () => {
    const packageJson = JSON.parse(readFileSync("package.json", "utf8")) as {
      scripts: Record<string, string>;
    };
    const workflow = readFileSync("../../.github/workflows/deploy-codex-shell.yml", "utf8");

    expect(packageJson.scripts["deploy:preview"]).toBe("wrangler deploy --env preview");
    expect(workflow).toContain("if: github.ref == 'refs/heads/preview'");
    expect(workflow).toContain("run: corepack pnpm install --frozen-lockfile");
    expect(workflow).toContain("run: node --run check");
    expect(workflow).toContain("run: node --run test");
    expect(workflow).toContain("run: node --run deploy:preview");
    expect(workflow).not.toContain("npm ci");
    expect(workflow).not.toContain("- main");
  });
});
