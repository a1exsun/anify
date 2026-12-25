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

  it("uses only the canonical E2E Firebase credential namespace", () => {
    const cloudE2e = readFileSync("scripts/e2e-cloud.ts", "utf8");

    for (const name of [
      "E2E_FIREBASE_TOKEN",
      "E2E_FIREBASE_API_KEY",
      "E2E_FIREBASE_EMAIL",
      "E2E_FIREBASE_PASSWORD",
    ]) {
      expect(cloudE2e).toContain(`process.env.${name}`);
    }
    expect(cloudE2e).not.toContain("TUI_FIREBASE_");
  });

  it("resets the authenticated Preview save before running Codex scenarios", () => {
    const cloudE2e = readFileSync("scripts/e2e-cloud.ts", "utf8");
    const resetIndex = cloudE2e.indexOf("await resetPreviewSave(bearerToken)");
    const firstScenarioIndex = cloudE2e.indexOf("await runStep(bearerToken, canonicalTownPrecondition");

    expect(resetIndex).toBeGreaterThan(-1);
    expect(firstScenarioIndex).toBeGreaterThan(resetIndex);
    expect(cloudE2e).toContain('method: "DELETE"');
    expect(cloudE2e).toContain('"idempotency-key": `${executionId}-reset-preview-save`');
  });
});
