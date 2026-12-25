import type {
  AdventureSession,
  BattleCombatant,
  BattleState,
  CoreSaveData,
  NarrativeState,
  ResumeCheckpoint,
} from '@/types/engine';

import { e2eUser } from './auth.ts';
import { e2eWorld } from './world.ts';

const NOW = '2026-04-26T00:00:00.000Z';

export function cloneFixture<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export const e2ePlayerCombatant: BattleCombatant = {
  id: 'player',
  name: 'E2E Player',
  hp: 40,
  maxHp: 40,
  attack: 8,
  defense: 4,
  speed: 6,
  isPlayer: true,
  critRate: 0.05,
  evaRate: 0.02,
  res: 0,
  abilities: ['basic-strike'],
  level: 1,
};

export const e2eTrainingWolfCombatant: BattleCombatant = {
  id: 'training-wolf',
  name: 'Training Wolf',
  hp: 24,
  maxHp: 24,
  attack: 5,
  defense: 2,
  speed: 5,
  isPlayer: false,
  critRate: 0,
  evaRate: 0,
  res: 0,
  abilities: ['bite'],
  level: 1,
};

export function createBattleState(): BattleState {
  return {
    playerCombatant: cloneFixture(e2ePlayerCombatant),
    enemies: [cloneFixture(e2eTrainingWolfCombatant)],
    turn: 1,
    log: ['Training Wolf appears.'],
    areaId: 'forest',
    skillCooldowns: {},
  };
}

export function createAdventureSession(overrides: Partial<AdventureSession> = {}): AdventureSession {
  return {
    sessionId: 'e2e-adventure', areaId: 'forest', returnTownAreaId: 'town', phase: 'active', campaignZero: false, showcase: 0,
    partyCharacterIds: ['lynn', 'lyra'], gmThreadId: 'gm:e2e-adventure', startedAt: NOW,
    turnCount: 1, choices: ['Search the clearing', 'Start training battle', 'Return to town'],
    ...overrides,
  };
}

function createNarrativeState(): NarrativeState {
  return {
    version: 2,
    userId: e2eUser.uid,
    worldId: 'e2e-world',
    lastUpdated: NOW,
    activeCampaignPhase: 'intro',
    characterRelations: {},
    adventureProgress: {},
    gmMemory: [],
    narrativeFlags: {},
    transcript: [
      {
        id: 'e2e-transcript-1',
        channel: 'adventure',
        scopeType: 'area',
        scopeId: 'forest',
        text: 'Lyra points out fresh tracks near the practice clearing.',
        committedAt: NOW,
      },
    ],
    areaSummaries: {},
    characterSummaries: {},
  };
}

function createResumeCheckpoint(adventure: AdventureSession | null, battleState: BattleState | null, areaId: string): ResumeCheckpoint {
  const area = e2eWorld.areas.find((candidate) => candidate.id === areaId);
  return { revision: 1, stateNode: battleState ? 'battle.await_action' : adventure?.phase === 'active' ? 'adventure.await_choice' : area?.type === 'town' ? 'town' : 'adventure.ready',
    areaId, updatedAt: NOW, lastCommandId: null };
}

export function createBaseSave(overrides: Partial<CoreSaveData> = {}): CoreSaveData {
  const adventure = overrides.adventure !== undefined ? overrides.adventure
    : !overrides.currentAreaId || overrides.currentAreaId === 'forest' ? createAdventureSession() : null;
  const battleState = overrides.battleState ?? null;
  const resumeCheckpoint = overrides.resumeCheckpoint ?? createResumeCheckpoint(adventure, battleState, overrides.currentAreaId ?? 'forest');

  return {
    version: 5,
    userId: e2eUser.uid,
    worldId: 'e2e-world',
    lastSaved: NOW,
    language: 'en',
    player: {
      level: 1,
      exp: 0,
      hp: 40,
      maxHp: 40,
      mp: 12,
      maxMp: 12,
      sp: 10,
      maxSp: 10,
      gold: 100,
      gem: 5,
    },
    quests: {
      completedQuests: [],
      activeQuests: [],
      trackedQuestId: null,
    },
    inventorySlotLimit: 100,
    characterStats: { nextLevelExperience: 100, levelProgress: 0, effectiveMaxHp: 40, effectiveMaxMp: 12, attack: 13, defense: 7, speed: 10, criticalChance: 0.05, evasionChance: 0.03, resistance: 0 },
    questStatuses: {},
    mediaUnlocked: { image: true, video: true },
    inventory: [
      {
        itemId: 'iron-sword',
        name: 'Iron Sword',
        description: 'A plain blade balanced for practice.',
        kind: 'equipment',
        quantity: 1,
        slot: 'weapon',
        icon: '🗡️',
        rarity: 'common',
        stats: [{ name: 'ATK', value: 3 }],
      },
      {
        itemId: 'healing-potion',
        name: 'Healing Potion',
        description: 'Restores a small amount of health.',
        kind: 'consumable',
        quantity: 2,
        icon: '🧪',
        rarity: 'common',
      },
      {
        itemId: 'return-scroll',
        name: 'Return Scroll',
        description: 'Returns the player to town.',
        kind: 'consumable',
        quantity: 1,
        icon: '📜',
        rarity: 'common',
      },
    ],
    visitedAreas: ['town', 'forest'],
    flags: {},
    learnedSkills: ['basic-strike'],
    narrative: createNarrativeState(),
    currentAreaId: 'forest',
    pendingAdventureOriginAreaId: null,
    equippedItems: [],
    resumeCheckpoint,
    battleState,
    adventure,
    dynamicQuests: {
      quests: [],
      activeQuestIds: [],
      completedQuestIds: [],
      trackedQuestId: null,
    },
    storyProgress: {
      activeCampaignId: null,
      completedCampaignIds: [],
      completedTaskIds: [],
      campaigns: {},
    },
    pendingQuestOffers: [],
    statusEffects: [],
    memories: {
      unlocked: [],
      new: [],
    },
    ...overrides,
  };
}

export function createBattleSave(): CoreSaveData {
  const battleState = createBattleState();
  const adventure = createAdventureSession();
  return createBaseSave({ currentAreaId: 'forest', adventure, battleState,
    resumeCheckpoint: createResumeCheckpoint(adventure, battleState, 'forest') });
}

export function createPostEquipSave(): CoreSaveData {
  return createBaseSave({
    equippedItems: ['iron-sword'],
  });
}
