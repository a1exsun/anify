import { describe, expect, it } from "vitest";

import { assertWebAdventureEndOutput, assertWebAdventureOutput } from "../scripts/e2e-output-contract.ts";

describe("cloud E2E Web output contract", () => {
  it("accepts a committed opening with one final three-choice marker", () => {
    expect(() => assertWebAdventureOutput(
      'The trail opens beneath silver leaves.\n[CHOICES: ["Enter the grove","Inspect the tracks","Wait and listen"]]',
      { checkCard: "forbidden" },
    )).not.toThrow();
  });

  it("accepts a resolved D20 turn with the exact Web check card", () => {
    expect(() => assertWebAdventureOutput([
      "The snapped branch reveals a hidden path.",
      '[SYSTEM_MESSAGE: {"tier":"success_with_cost","title":"Wisdom (Perception)","description":"15 vs DC 14 — success."}]',
      '[CHOICES: ["Follow the path","Mark the tree","Return to the road"]]',
    ].join("\n"), { checkCard: "required" })).not.toThrow();
  });

  it("accepts a deterministic retreat with one final adventure-end marker", () => {
    expect(() => assertWebAdventureEndOutput(
      'The Return Scroll carries the party home.\n[ADVENTURE_END: {"outcome":"retreat","flagsSet":[]}]',
      "retreat",
    )).not.toThrow();
  });

  it.each([
    '[ADVENTURE_END: {"outcome":"success","flagsSet":[]}]',
    '[ADVENTURE_END: {"outcome":"retreat","flagsSet":[]}]\nTrailing prose',
    '[CHOICES: ["A","B","C"]]\n[ADVENTURE_END: {"outcome":"retreat","flagsSet":[]}]',
  ])("rejects an invalid deterministic retreat", (output) => {
    expect(() => assertWebAdventureEndOutput(output, "retreat")).toThrow();
  });

  it.each([
    "1. Enter the grove\n2. Inspect the tracks\n3. Wait",
    '**Check: Wisdom (Perception) 15 vs DC 14 — success.**\n[CHOICES: ["A","B","C"]]',
    '[SYSTEM_MESSAGE: {"tier":"success","title":"Wisdom (Perception)","description":"15 vs DC 14 — success."}]\n[CHOICES: ["A","B","C"]]',
    '[CHOICES: ["A","B"]]',
    '[CHOICES: ["A","B","C"]]\nTrailing prose',
  ])("rejects output outside the single Web grammar", (output) => {
    expect(() => assertWebAdventureOutput(output, { checkCard: "forbidden" })).toThrow();
  });
});
