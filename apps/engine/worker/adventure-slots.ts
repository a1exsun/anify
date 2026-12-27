// Companion adventures: each published world played with one of the player's own companions keeps its own save.

import { isDraftWorld } from '@anify/module-contract/trial';
import { KvDataProvider } from '../src/adapters/server/KvDataProvider.ts';
import type { SaveLanguage } from '../src/types.ts';
import type { CanonicalSaveRecord } from './canonical-save.ts';
import { assertFitsWorld, initializeCanonicalGame } from './game-runtime.ts';
import { runOperationStage, sameSlot, StateConflict, type UserStateNamespace, type UserStateStageContext } from './operation-store.ts';
import type { AdventureSlot } from './user-state-do.ts';

type SlotRequest = { namespace: UserStateNamespace; worldData: KVNamespace; uid: string; operationId: string; slot: AdventureSlot };

/** A world, companion or media task this player cannot use; unknown and foreign IDs are indistinguishable. */
export class NotAvailable extends Error {
  readonly code: 'companion_not_found' | 'world_not_available' | 'media_not_found';

  constructor(code: NotAvailable['code']) {
    super(code);
    this.name = 'NotAvailable';
    this.code = code;
  }
}

async function requireOwnedCompanion(state: UserStateStageContext, companionId: string) {
  const companion = (await state.getCompanions()).find((entry) => entry.id === companionId);
  if (!companion) throw new NotAvailable('companion_not_found');
  return companion;
}

export async function enterAdventureSlot(input: SlotRequest & { language: SaveLanguage }): Promise<{ active: AdventureSlot }> {
  const { slot, language } = input;
  return runOperationStage({
    namespace: input.namespace,
    uid: input.uid,
    operationId: input.operationId,
    stage: 'adventure-enter',
    scope: 'switch',
    arguments: { ...slot, language },
    execute: async (state) => {
      const companion = await requireOwnedCompanion(state, slot.companionId);
      if (sameSlot(state.active, slot)) return { active: slot };
      // A trial is over as soon as the player enters another world, also in the middle of a turn or a battle.
      const inDraft = state.active !== null && isDraftWorld(state.active.worldId);
      if (state.active && !inDraft) throw new StateConflict('adventure_active', 'Leave the current companion adventure first.');
      if (!state.save) throw new StateConflict('save_not_initialized', 'Canonical save is not initialized.');
      if (state.pending && !inDraft) throw new StateConflict('pending_turn', 'Finish the pending GM turn before switching saves.');
      const provider = new KvDataProvider(input.worldData);
      const published = await provider.findEnterableWorld(slot.worldId, language);
      if (!published) throw new NotAvailable('world_not_available');

      const existing = await state.getSlot(slot);
      let save: CanonicalSaveRecord | undefined;
      if (!existing) {
        const { name, profession, gender, other } = state.save.profile;
        save = await initializeCanonicalGame({
          provider, uid: input.uid, worldId: slot.worldId, language, companion, profile: { name, profession, gender, other },
        });
      } else {
        assertFitsWorld(existing.save.game, published.world);
        if (existing.save.game.language !== language) {
          save = existing.save;
          save.game.language = language;
        }
      }
      state.switchTo({ slot, worldRevision: published.revision, save });
      return { active: slot };
    },
  });
}

export async function leaveAdventureSlot(input: SlotRequest): Promise<{ active: null }> {
  const { slot } = input;
  return runOperationStage({
    namespace: input.namespace,
    uid: input.uid,
    operationId: input.operationId,
    stage: 'adventure-leave',
    scope: 'switch',
    arguments: { ...slot },
    execute: async (state) => {
      await requireOwnedCompanion(state, slot.companionId);
      if (!state.active && await state.getSlot(slot)) return { active: null };
      if (!sameSlot(state.active, slot)) throw new StateConflict('adventure_mismatch', 'This companion adventure is not active.');
      if (state.pending && !isDraftWorld(slot.worldId)) {
        // A turn checked against a world that has since changed may never commit, so it cannot hold the player here.
        const published = await new KvDataProvider(input.worldData).findEnterableWorld(slot.worldId);
        if (published?.revision === state.worldRevision) {
          throw new StateConflict('pending_turn', 'Finish the pending GM turn before switching saves.');
        }
      }
      state.switchTo(null);
      return { active: null };
    },
  });
}
