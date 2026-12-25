import { useSyncExternalStore } from "react";

import type { PaintingState } from "../adventure-entry/painting.ts";
import type { CoreSaveData } from "@/types/engine";
import { clearAdventureClientState } from "./clearAdventureClientState.ts";

export interface RemotePlayerProfileV2 {
  isInitialized: boolean;
  name: string;
  profession: string;
  gender: string;
  other: string;
}

export interface RemoteSaveRecordV2 {
  schema_version: "anify-save-v2";
  uid: string;
  slot: "GM";
  profile: RemotePlayerProfileV2;
  game: CoreSaveData;
  gm_memory: string[];
  party_memory: string[];
  turn_log: Record<string, unknown>[];
  created_at: string;
  updated_at: string;
}

export interface RemoteSaveEnvelopeV2 extends PaintingState {
  initialized: boolean;
  record: RemoteSaveRecordV2 | null;
}

const CHARACTER_STAT_KEYS = [
  "nextLevelExperience",
  "levelProgress",
  "effectiveMaxHp",
  "effectiveMaxMp",
  "attack",
  "defense",
  "speed",
  "criticalChance",
  "evasionChance",
  "resistance",
] as const;

let currentRecord: RemoteSaveRecordV2 | null = null;
let scopeController = new AbortController();
const listeners = new Set<() => void>();

/** Identifies whose reality the current save shows: a companion adventure is separate even in the same world. */
function getRemoteSaveScope(): string | null {
  return currentRecord
    ? JSON.stringify([currentRecord.uid, currentRecord.game.worldId, currentRecord.game.companion?.id ?? null])
    : null;
}

/** Aborts once the player switches account, world or companion, so a late result cannot reach the next one. */
export function getRemoteSaveSignal(): AbortSignal {
  return scopeController.signal;
}

export interface ActiveAdventure {
  worldId: string;
  companionId: string;
}

/** The adventure slot the page currently shows; Engine refuses a write aimed at any other slot. */
export function getActiveAdventure(): ActiveAdventure | null {
  const game = currentRecord?.game;
  return game?.companion ? { worldId: game.worldId, companionId: game.companion.id } : null;
}

let painting: PaintingState = {};

export function getPaintingState(): PaintingState {
  return painting;
}

export function setRemoteSaveRecord(record: RemoteSaveRecordV2 | null, state?: PaintingState): void {
  painting = record && state ? { prologue: state.prologue, pending: state.pending } : {};
  const previousScope = getRemoteSaveScope();
  currentRecord = record;
  if (previousScope && previousScope !== getRemoteSaveScope()) {
    scopeController.abort();
    scopeController = new AbortController();
    clearAdventureClientState();
  }
  listeners.forEach((listener) => listener());
}

export function getRemoteSaveRecord(): RemoteSaveRecordV2 | null {
  return currentRecord;
}

export function useRemoteSaveRecord(): RemoteSaveRecordV2 | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getRemoteSaveRecord,
    getRemoteSaveRecord,
  );
}

export function parseRemoteSaveEnvelope(value: unknown): RemoteSaveEnvelopeV2 {
  if (!value || typeof value !== "object") throw new Error("Engine save response is not an object.");
  const envelope = value as Partial<RemoteSaveEnvelopeV2>;
  if (typeof envelope.initialized !== "boolean") throw new Error("Engine save response is missing initialized.");
  if (envelope.record !== null && envelope.record !== undefined && typeof envelope.record !== "object") {
    throw new Error("Engine save response contains an invalid record.");
  }
  if (envelope.record) {
    const profile = envelope.record.profile;
    const characterStats = envelope.record.game?.characterStats;
    if (
      !profile
      || typeof profile !== "object"
      || typeof profile.name !== "string"
      || typeof profile.isInitialized !== "boolean"
      || typeof profile.profession !== "string"
      || typeof profile.gender !== "string"
      || typeof profile.other !== "string"
    ) {
      throw new Error("Engine save response contains an invalid player profile.");
    }
    if (
      !characterStats
      || typeof characterStats !== "object"
      || CHARACTER_STAT_KEYS.some((key) => (
        typeof characterStats[key] !== "number" || !Number.isFinite(characterStats[key])
      ))
    ) {
      throw new Error("Engine save response contains invalid computed character stats.");
    }
  }
  const { prologue, pending } = envelope;
  if (prologue !== undefined && !['available', 'resume', 'completed', 'unavailable'].includes(prologue)) {
    throw new Error('Invalid prologue status.');
  }
  if (pending !== undefined && typeof pending !== 'boolean') throw new Error('Invalid pending status.');
  return { initialized: envelope.initialized, record: envelope.record ?? null, prologue, pending };
}
