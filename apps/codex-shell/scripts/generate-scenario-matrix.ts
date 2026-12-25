#!/usr/bin/env tsx
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

type Scenario = {
  id: string;
  layer: string;
  feature: string;
  title: string;
  required: boolean;
};

type ScenarioStatus = "passed" | "failed" | "missing";

type MatrixRow = Scenario & {
  status: ScenarioStatus;
  tests: string[];
};

const scenarios = JSON.parse(readFileSync("tests/scenarios.json", "utf8")) as Scenario[];
const resultFiles = ["test-results/vitest-node.json", "test-results/vitest-worker.json"];
const testResults = resultFiles.flatMap(readVitestResults);

const rows: MatrixRow[] = scenarios.map((scenario) => {
  const matching = testResults.filter((test) => test.name.includes(`[${scenario.id}]`));
  const status: ScenarioStatus =
    matching.length === 0 ? "missing" : matching.some((test) => test.status === "failed") ? "failed" : "passed";
  return {
    ...scenario,
    status,
    tests: matching.map((test) => test.name),
  };
});

mkdirSync("test-results", { recursive: true });
writeFileSync("test-results/scenario-matrix.json", `${JSON.stringify(rows, null, 2)}\n`);
writeFileSync("test-results/scenario-matrix.md", renderMarkdown(rows));
writeSyntheticAllureResults(rows);

const failedRequired = rows.filter((row) => row.required && row.status !== "passed");
if (failedRequired.length > 0) {
  console.error(
    `Required scenarios are not passing: ${failedRequired.map((row) => `${row.id}:${row.status}`).join(", ")}`,
  );
  process.exit(1);
}

console.log(`Scenario matrix written for ${rows.length} scenarios.`);

function readVitestResults(path: string): Array<{ name: string; status: "passed" | "failed" }> {
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as unknown;
    return extractResults(parsed);
  } catch {
    return [];
  }
}

function extractResults(value: unknown): Array<{ name: string; status: "passed" | "failed" }> {
  const results: Array<{ name: string; status: "passed" | "failed" }> = [];
  walk(value, results);
  return results;
}

function walk(value: unknown, results: Array<{ name: string; status: "passed" | "failed" }>): void {
  if (!value || typeof value !== "object") {
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      walk(item, results);
    }
    return;
  }

  const object = value as Record<string, unknown>;
  const name = testName(object);
  const status = testStatus(object);
  if (name && status) {
    results.push({ name, status });
  }

  for (const child of Object.values(object)) {
    if (child && typeof child === "object") {
      walk(child, results);
    }
  }
}

function testName(object: Record<string, unknown>): string | null {
  for (const key of ["fullName", "name", "title"]) {
    const value = object[key];
    if (typeof value === "string" && /\[[A-Z]+-[A-Z]+-\d+\]/.test(value)) {
      return value;
    }
  }
  return null;
}

function testStatus(object: Record<string, unknown>): "passed" | "failed" | null {
  const raw = object.status ?? object.state;
  if (raw === "passed" || raw === "pass" || raw === "ok") {
    return "passed";
  }
  if (raw === "failed" || raw === "fail" || raw === "error") {
    return "failed";
  }
  return null;
}

function renderMarkdown(rows: MatrixRow[]): string {
  const lines = [
    "# codex-shell Test Scenario Matrix",
    "",
    "| ID | Layer | Feature | Required | Status | Tests |",
    "| --- | --- | --- | --- | --- | --- |",
  ];
  for (const row of rows) {
    lines.push(
      [
        row.id,
        row.layer,
        row.feature,
        row.required ? "yes" : "no",
        row.status,
        row.tests.length > 0 ? row.tests.map(escapePipes).join("<br>") : "-",
      ].join(" | ").replace(/^/, "| ").replace(/$/, " |"),
    );
  }
  lines.push("");
  return lines.join("\n");
}

function escapePipes(value: string): string {
  return value.replaceAll("|", "\\|");
}

function writeSyntheticAllureResults(rows: MatrixRow[]): void {
  if (!existsSync("allure-results")) {
    return;
  }

  mkdirSync("allure-results", { recursive: true });
  for (const row of rows) {
    const uuid = randomUUID();
    const status = row.status === "passed" ? "passed" : row.status === "failed" ? "failed" : "skipped";
    writeFileSync(
      `allure-results/${uuid}-result.json`,
      `${JSON.stringify(
        {
          uuid,
          historyId: `scenario:${row.id}`,
          testCaseId: `scenario:${row.id}`,
          name: `[${row.id}] ${row.title}`,
          fullName: `scenario-matrix.${row.id}`,
          status,
          stage: "finished",
          statusDetails:
            row.status === "missing"
              ? { message: row.required ? "Required scenario has no passing test." : "Optional scenario not run." }
              : undefined,
          labels: [
            { name: "epic", value: "codex-shell" },
            { name: "feature", value: `${row.layer}/${row.feature}` },
            { name: "story", value: row.id },
            { name: "tag", value: row.layer },
            { name: "tag", value: row.feature },
            { name: "tag", value: row.required ? "required" : "optional" },
          ],
          parameters: [
            { name: "scenarioId", value: row.id },
            { name: "required", value: String(row.required) },
            { name: "coveredTests", value: String(row.tests.length) },
          ],
        },
        null,
        2,
      )}\n`,
    );
  }
}
