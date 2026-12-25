import assert from "node:assert/strict";

type JsonObject = { [key: string]: unknown };
type Marker = { type: string; payload: unknown };

type AdventureOutputExpectation = {
  checkCard: "forbidden" | "required";
};

type AdventureEndOutcome = "success" | "failure" | "retreat";

const MARKER_LINE = /^\[([A-Z][A-Z_]*):\s*(.+)\]$/u;
const CHECK_CARD_TIERS = new Set(["critical_success", "success_with_cost", "failure"]);
const ADVENTURE_OUTCOMES = new Set(["success", "failure", "retreat"]);
const CHECK_DESCRIPTION = /^-?\d+ vs DC \d+ — (critical_success|success|failure|critical_failure)\.$/u;

export function assertWebAdventureOutput(
  finalResponse: string,
  expectation: AdventureOutputExpectation,
): void {
  assert.doesNotMatch(finalResponse, /\*\*\s*Check\s*:/iu, "must not render a Markdown check summary");
  assert.doesNotMatch(
    finalResponse,
    /^\s*(?:Option\s*)?[123][.)、:：]\s+/gimu,
    "must not render numbered choices outside the CHOICES marker",
  );

  const lines = finalResponse.replace(/\r\n?/gu, "\n").split("\n");
  const nonEmptyLines = lines.map((line) => line.trim()).filter(Boolean);
  assert.ok(nonEmptyLines.length > 0, "final response must not be empty");

  const markers = lines.flatMap((line) => parseMarkerLine(line.trim()));
  const choices = markers.filter((marker) => marker.type === "CHOICES");
  assert.equal(choices.length, 1, "normal adventure output must contain exactly one CHOICES marker");
  assert.equal(MARKER_LINE.exec(nonEmptyLines.at(-1)!)?.[1], "CHOICES", "CHOICES must be the final non-empty line");

  const checkCards = markers.filter((marker) => marker.type === "SYSTEM_MESSAGE");
  assert.equal(
    checkCards.length,
    expectation.checkCard === "required" ? 1 : 0,
    expectation.checkCard === "required"
      ? "resolved non-secret D20 output must contain exactly one SYSTEM_MESSAGE marker"
      : "opening output must not contain a SYSTEM_MESSAGE marker",
  );
}

export function assertWebAdventureEndOutput(
  finalResponse: string,
  expectedOutcome: AdventureEndOutcome,
): void {
  const lines = finalResponse.replace(/\r\n?/gu, "\n").split("\n");
  const nonEmptyLines = lines.map((line) => line.trim()).filter(Boolean);
  assert.ok(nonEmptyLines.length > 0, "final response must not be empty");

  const markers = lines.flatMap((line) => parseMarkerLine(line.trim()));
  const endings = markers.filter((marker) => marker.type === "ADVENTURE_END");
  assert.equal(endings.length, 1, "adventure return must contain exactly one ADVENTURE_END marker");
  assert.equal(
    MARKER_LINE.exec(nonEmptyLines.at(-1)!)?.[1],
    "ADVENTURE_END",
    "ADVENTURE_END must be the final non-empty line",
  );
  assert.equal(markers.filter((marker) => marker.type === "CHOICES").length, 0, "ended adventure must not offer choices");
  assert.equal(
    (endings[0]!.payload as JsonObject).outcome,
    expectedOutcome,
    `ADVENTURE_END outcome must be ${expectedOutcome}`,
  );
}

function parseMarkerLine(line: string): Marker[] {
  const match = MARKER_LINE.exec(line);
  if (!match) {
    assert.ok(
      !/^\[[A-Z][A-Z_]*:/u.test(line),
      `marker must occupy one complete line and contain valid JSON: ${line}`,
    );
    return [];
  }

  let payload: unknown;
  try {
    payload = JSON.parse(match[2]!);
  } catch {
    assert.fail(`marker must contain valid JSON: ${line}`);
  }

  const marker = { type: match[1]!, payload };
  assertValidMarker(marker);
  return [marker];
}

function assertValidMarker(marker: Marker): void {
  const { type, payload } = marker;
  if (type === "CHOICES") {
    assert.ok(
      Array.isArray(payload) && payload.length === 3 && payload.every(isNonEmptyString),
      "CHOICES must contain exactly three non-empty strings",
    );
    return;
  }

  if (type === "BATTLE") {
    assert.ok(
      isExactRecord(payload, ["enemyId"]) && isNonEmptyString(payload.enemyId),
      "BATTLE must contain only a non-empty enemyId",
    );
    return;
  }

  if (type === "ADVENTURE_END") {
    assert.ok(
      isExactRecord(payload, ["outcome", "flagsSet"])
        && typeof payload.outcome === "string"
        && ADVENTURE_OUTCOMES.has(payload.outcome)
        && Array.isArray(payload.flagsSet)
        && payload.flagsSet.every(isNonEmptyString),
      "ADVENTURE_END must match the exact Web payload",
    );
    return;
  }

  if (type === "ITEM_GIVE") {
    assert.ok(
      isExactRecord(payload, ["itemId", "quantity"])
        && isNonEmptyString(payload.itemId)
        && Number.isInteger(payload.quantity)
        && (payload.quantity as number) > 0,
      "ITEM_GIVE must match the exact Web payload",
    );
    return;
  }

  if (type === "SYSTEM_MESSAGE") {
    assert.ok(
      isExactRecord(payload, ["tier", "title", "description"])
        && typeof payload.tier === "string"
        && CHECK_CARD_TIERS.has(payload.tier)
        && isNonEmptyString(payload.title)
        && typeof payload.description === "string"
        && CHECK_DESCRIPTION.test(payload.description),
      "SYSTEM_MESSAGE must match the exact Web check-card payload",
    );
    assertCheckTierMatchesOutcome(payload as JsonObject);
    return;
  }

  assert.fail(`unrecognized Web marker: ${type}`);
}

function assertCheckTierMatchesOutcome(payload: JsonObject): void {
  const outcome = CHECK_DESCRIPTION.exec(payload.description as string)?.[1];
  const expectedTier = outcome === "critical_success"
    ? "critical_success"
    : outcome === "success"
      ? "success_with_cost"
      : "failure";
  assert.equal(payload.tier, expectedTier, "SYSTEM_MESSAGE tier must match the Engine outcome");
}

function isExactRecord(value: unknown, keys: readonly string[]): value is JsonObject {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const recordKeys = Object.keys(value);
  return recordKeys.length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}
