// src/narrative-types.ts — Per-player narrative state types + mutations

// ============================================================================
// TYPES
// ============================================================================

export interface CharacterRelation {
  favorability: number;              // -100 ~ 100
  lastInteraction: string;           // ISO timestamp
  summary: string;
  significantEvents: string[];
}

export interface AreaProgress {
  timesEntered: number;
  completed: boolean;
  lastNarrative: string;
  defeatedEnemies: string[];
}

export interface NarrativeTranscriptEntry {
  id: string;
  channel: 'adventure' | 'battle' | 'system';
  scopeType: 'area' | 'character' | 'global';
  scopeId: string;
  text: string;
  committedAt: string;
}

interface NarrativeScopeSummary {
  scopeId: string;
  summary: string;
  updatedAt: string;
}

export interface NarrativeState {
  version: 2;
  userId: string;
  worldId: string;
  lastUpdated: string;               // ISO timestamp
  activeCampaignPhase?: string;      // human-readable active campaign description for GM
  characterRelations: Record<string, CharacterRelation>;
  adventureProgress: Record<string, AreaProgress>;
  gmMemory: string[];                // last 20 GM summaries
  narrativeFlags: Record<string, string>;
  transcript: NarrativeTranscriptEntry[];
  areaSummaries: Record<string, NarrativeScopeSummary>;
  characterSummaries: Record<string, NarrativeScopeSummary>;
}

// ============================================================================
// MUTATIONS
// ============================================================================

const MAX_GM_MEMORY = 20;

const MAX_TRANSCRIPT = 200;

export function appendNarrativeTranscript(
  state: NarrativeState,
  entry: Omit<NarrativeTranscriptEntry, 'id' | 'committedAt'>,
): NarrativeTranscriptEntry {
  const committedAt = new Date().toISOString();
  const nextEntry: NarrativeTranscriptEntry = {
    id: `${entry.channel}:${entry.scopeType}:${entry.scopeId}:${Date.now().toString(36)}`,
    committedAt,
    ...entry,
  };
  state.transcript.push(nextEntry);
  if (state.transcript.length > MAX_TRANSCRIPT) {
    state.transcript = state.transcript.slice(-MAX_TRANSCRIPT);
  }
  state.lastUpdated = committedAt;

  const targetSummaries = entry.scopeType === 'character'
    ? state.characterSummaries
    : state.areaSummaries;

  targetSummaries[entry.scopeId] = {
    scopeId: entry.scopeId,
    summary: entry.text,
    updatedAt: committedAt,
  };

  return nextEntry;
}

/**
 * Append a GM memory summary, capping at MAX_GM_MEMORY entries.
 */
export function appendGmMemory(state: NarrativeState, summary: string): void {
  state.gmMemory.push(summary);
  if (state.gmMemory.length > MAX_GM_MEMORY) {
    state.gmMemory = state.gmMemory.slice(-MAX_GM_MEMORY);
  }
  state.lastUpdated = new Date().toISOString();
}

/**
 * Update character relation after interaction.
 */
export function updateCharacterRelation(
  state: NarrativeState,
  characterId: string,
  update: Partial<Pick<CharacterRelation, 'favorability' | 'summary'>> & { event?: string },
): void {
  if (!state.characterRelations[characterId]) {
    state.characterRelations[characterId] = {
      favorability: 0,
      lastInteraction: new Date().toISOString(),
      summary: '',
      significantEvents: [],
    };
  }

  const rel = state.characterRelations[characterId];
  rel.lastInteraction = new Date().toISOString();

  if (update.favorability !== undefined) {
    rel.favorability = Math.max(-100, Math.min(100, update.favorability));
  }
  if (update.summary !== undefined) {
    rel.summary = update.summary;
  }
  if (update.event) {
    rel.significantEvents.push(update.event);
  }

  state.lastUpdated = new Date().toISOString();
}

/**
 * Record adventure area progress.
 */
export function updateAreaProgress(
  state: NarrativeState,
  areaId: string,
  update: { entered?: boolean; completed?: boolean; narrative?: string; defeatedEnemy?: string },
): void {
  if (!state.adventureProgress[areaId]) {
    state.adventureProgress[areaId] = {
      timesEntered: 0,
      completed: false,
      lastNarrative: '',
      defeatedEnemies: [],
    };
  }

  const progress = state.adventureProgress[areaId];
  if (update.entered) progress.timesEntered += 1;

  if (update.completed !== undefined) {
    progress.completed = update.completed;
  }
  if (update.narrative !== undefined) {
    progress.lastNarrative = update.narrative;
  }
  if (update.defeatedEnemy && !progress.defeatedEnemies.includes(update.defeatedEnemy)) {
    progress.defeatedEnemies.push(update.defeatedEnemy);
  }

  state.lastUpdated = new Date().toISOString();
}
