import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { normalizeEngineSave } from "../src/lib/save-cache.ts";
import type { AdventureSession, CoreSaveData } from "../src/types/engine.ts";

function createAdventure(areaId: string): AdventureSession {
  return {
    sessionId: "adventure-1",
    areaId,
    returnTownAreaId: "town",
    phase: "active",
    campaignZero: false,
    showcase: 0,
    partyCharacterIds: ["lynn", "lyra"],
    gmThreadId: "gm-thread-1",
    startedAt: "2026-07-10T00:00:00.000Z",
    turnCount: 1,
    choices: [],
  };
}

function createCoreSave(adventure: AdventureSession | null): CoreSaveData {
  const timestamp = "2026-07-10T00:00:00.000Z";
  return {
    version: 5,
    inventorySlotLimit: 100,
    mediaUnlocked: { image: true, video: true },
    userId: "user-1",
    worldId: "anthromyth",
    lastSaved: timestamp,
    player: {
      level: 1,
      exp: 0,
      hp: 100,
      maxHp: 100,
      mp: 50,
      maxMp: 50,
      sp: 100,
      maxSp: 100,
      gold: 0,
      gem: 0,
    },
    quests: { completedQuests: [], activeQuests: [], trackedQuestId: null },
    inventory: [],
    visitedAreas: [],
    flags: {},
    pendingAdventureOriginAreaId: null,
    learnedSkills: [],
    dynamicQuests: { quests: [], activeQuestIds: [], completedQuestIds: [], trackedQuestId: null },
    characterStats: {
      nextLevelExperience: 100,
      levelProgress: 0,
      effectiveMaxHp: 100,
      effectiveMaxMp: 50,
      attack: 16,
      defense: 7,
      speed: 11,
      criticalChance: 0,
      evasionChance: 0,
      resistance: 0,
    },
    questStatuses: {},
    storyProgress: { activeCampaignId: null, completedCampaignIds: [], completedTaskIds: [], campaigns: {} },
    narrative: {
      version: 2,
      userId: "user-1",
      worldId: "anthromyth",
      lastUpdated: timestamp,
      characterRelations: {},
      adventureProgress: {},
      gmMemory: [],
      narrativeFlags: {},
      transcript: [],
      areaSummaries: {},
      characterSummaries: {},
    },
    resumeCheckpoint: {
      revision: 1,
      stateNode: "adventure.await_choice",
      areaId: adventure?.areaId ?? null,
      updatedAt: timestamp,
    },
    battleState: null,
    adventure,
  };
}

test("normalizeEngineSave preserves the canonical Engine save by identity", () => {
  const save = createCoreSave(createAdventure("canonical-forest"));
  const normalized = normalizeEngineSave(save);

  assert.equal(normalized, save);
  assert.deepEqual(normalized.adventure, save.adventure);
});

test("normalizeEngineSave preserves canonical null sessions", () => {
  const normalized = normalizeEngineSave(createCoreSave(null));

  assert.equal(normalized.adventure, null);
  assert.equal(normalized.battleState, null);
});

test("the Web save cache never rewrites canonical Engine language", () => {
  const source = readFileSync(new URL("../src/hooks/useSave.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /save\.language\s*=/u);
  assert.doesNotMatch(source, /Syncing saveLanguage to settingsLanguage/u);
});

test("save cache identity is scoped to the authenticated Firebase uid", () => {
  const source = readFileSync(new URL("../src/hooks/useSave.ts", import.meta.url), "utf8");
  const api = readFileSync(new URL("../src/lib/api.ts", import.meta.url), "utf8");
  const gameEngine = readFileSync(new URL("../src/hooks/useGameEngine.ts", import.meta.url), "utf8");
  assert.match(source, /getSaveCacheKey\(authState\.user!\.uid\)/u);
  assert.match(source, /getCurrentAuthUser\(\)\?\.uid !== expectedUid/u);
  assert.match(source, /previousUid !== nextUid/u);
  assert.match(api, /getCurrentAuthUser\(\)\?\.uid !== user\?\.uid/u);
  assert.match(gameEngine, /getCurrentAuthUser\(\)\?\.uid !== expectedUid/u);
  assert.match(gameEngine, /record\.uid !== expectedUid/u);
});
