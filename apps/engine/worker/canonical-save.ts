import { calculatePlayerCharacterStats } from '../src/character-stats.ts';
import type { CoreSaveData } from '../src/types.ts';
import { CHARACTER_ID } from './characters.ts';
import type { StoredTurnEntry } from './turn-entry.ts';

export interface CanonicalPlayerProfile {
  isInitialized: boolean;
  name: string;
  profession: string;
  gender: string;
  other: string;
}

export interface CanonicalSaveRecord {
  schema_version: 'anify-save-v3';
  uid: string;
  slot: 'GM';
  profile: CanonicalPlayerProfile;
  game: CoreSaveData;
  turn_log: StoredTurnEntry[];
  created_at: string;
  updated_at: string;
}

export interface CanonicalSaveEnvelope {
  initialized: boolean;
  record: CanonicalSaveRecord | null;
}

export type CanonicalSaveReplacementResult =
  | { ok: true; record: CanonicalSaveRecord }
  | { ok: false; error: 'invalid_save_record' | 'save_owner_mismatch' };

export function canonicalSaveEnvelope(record: CanonicalSaveRecord | null): CanonicalSaveEnvelope {
  return {
    initialized: record !== null,
    record,
  };
}

export function parseCanonicalSaveReplacement(
  value: unknown,
  expectedUid: string,
): CanonicalSaveReplacementResult {
  if (!isObject(value)) return { ok: false, error: 'invalid_save_record' };
  if (value.uid !== expectedUid) return { ok: false, error: 'save_owner_mismatch' };
  if (!isCanonicalSave(value) || value.profile.name.length > 20) return { ok: false, error: 'invalid_save_record' };

  const game: Record<string, unknown> = { ...value.game };
  delete game.inventorySlotLimit;
  delete game.characterStats;
  delete game.questStatuses;
  delete game.mediaUnlocked;
  return {
    ok: true,
    record: { ...value, game } as unknown as CanonicalSaveRecord,
  };
}

/** Whether this Engine can read a stored save. */
export function isCanonicalSave(value: unknown): value is CanonicalSaveRecord {
  return isObject(value)
    && value.schema_version === 'anify-save-v3'
    && value.slot === 'GM'
    && isPlayerProfile(value.profile)
    && isCoreSave(value.game)
    && Array.isArray(value.turn_log)
    && isDateTime(value.created_at)
    && isDateTime(value.updated_at);
}

export function createCanonicalSaveRecord(input: {
  uid: string;
  profile: Omit<CanonicalPlayerProfile, 'isInitialized'>;
  game: CoreSaveData;
}): CanonicalSaveRecord {
  const now = new Date().toISOString();
  return {
    schema_version: 'anify-save-v3',
    uid: input.uid,
    slot: 'GM',
    profile: {
      isInitialized: true,
      ...input.profile,
    },
    game: input.game,
    turn_log: [],
    created_at: now,
    updated_at: now,
  };
}

export const PARTIAL_SAVE = 'save lists only the fields this call changed, null for a removed one. Every other field of the last save you read still holds.';

/** The fields that the GM has to renew after a call, also of the stats that Engine calculates and sends with a whole save. */
export function changedFields(before: CoreSaveData, after: CoreSaveData): Record<string, unknown> {
  const withStats = (game: CoreSaveData) => ({ ...game, characterStats: calculatePlayerCharacterStats(game) });
  return differences(withStats(before), withStats(after));
}

/** The fields of `after` that differ from `before`, nested like the save. A list is always complete. */
function differences(before: object, after: object): Record<string, unknown> {
  const old = before as Record<string, unknown>;
  const now = after as Record<string, unknown>;
  return Object.fromEntries([...new Set([...Object.keys(old), ...Object.keys(now)])]
    .filter((key) => JSON.stringify(old[key]) !== JSON.stringify(now[key]))
    .map((key) => {
      const [from, to] = [old[key], now[key]];
      return [key, isObject(from) && isObject(to) ? differences(from, to) : to ?? null];
    }));
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isPlayerProfile(value: unknown): value is CanonicalPlayerProfile {
  return isObject(value)
    && value.isInitialized === true
    && typeof value.name === 'string'
    && value.name.trim().length > 0
    && typeof value.profession === 'string'
    && typeof value.gender === 'string'
    && typeof value.other === 'string';
}

function isCoreSave(value: unknown): value is Record<string, unknown> {
  if (!isObject(value)) return false;
  const player = value.player;
  const narrative = value.narrative;
  return value.version === 5
    && typeof value.worldId === 'string'
    && value.worldId.length > 0
    && (value.language === 'en' || value.language === 'zh')
    && isObject(player)
    && PLAYER_STAT_KEYS.every((key) => typeof player[key] === 'number' && Number.isFinite(player[key]))
    && isObject(value.quests)
    && Array.isArray(value.inventory)
    && isStringArray(value.visitedAreas)
    && isObject(value.flags)
    && isStringArray(value.equippedItems)
    && isStringArray(value.learnedSkills)
    && typeof value.currentAreaId === 'string'
    && Array.isArray(value.pendingQuestOffers)
    && isObject(value.resumeCheckpoint)
    && isObject(value.dynamicQuests)
    && Array.isArray(value.dynamicQuests.quests)
    && isObject(value.storyProgress)
    && isObject(narrative)
    && value.battleState !== undefined
    && isAdventure(value.adventure)
    && isCompanion(value.companion);
}

/** Only a published character comes along, so an adventure with anybody else cannot go on. */
function isCompanion(value: unknown): boolean {
  return value === undefined || (isObject(value) && typeof value.id === 'string' && CHARACTER_ID.test(value.id)
    && typeof value.name === 'string' && typeof value.description === 'string');
}

/** Engine counts the steps of a prologue, so an adventure without its count cannot go on. */
function isAdventure(value: unknown): boolean {
  if (value === null) return true;
  if (!isObject(value)) return false;
  const step = value.prologueStep;
  return step === null || (Number.isInteger(step) && (step as number) >= 0);
}

const PLAYER_STAT_KEYS = [
  'level', 'exp', 'hp', 'maxHp', 'mp', 'maxMp', 'sp', 'maxSp', 'gold', 'gem',
] as const;

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

function isDateTime(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && Number.isFinite(Date.parse(value));
}
