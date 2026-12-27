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

interface AreaProgress {
  timesEntered: number;
  completed: boolean;
  lastNarrative: string;
  defeatedEnemies: string[];
}

export interface NarrativeState {
  activeCampaignPhase?: string;      // human-readable active campaign description for GM
  characterRelations: Record<string, CharacterRelation>;
  adventureProgress: Record<string, AreaProgress>;
}

// ============================================================================
// MUTATIONS
// ============================================================================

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
}
