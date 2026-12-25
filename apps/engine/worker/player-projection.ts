import { INVENTORY_SLOT_LIMIT } from '../src/app/actions/inventory.ts';
import { evaluateCondition, isQuestCompletable } from '../src/quest-engine.ts';
import {
  calculatePlayerCharacterStats,
  type PlayerCharacterStats,
} from '../src/character-stats.ts';
import { adventureMediaUnlocked } from '../src/app/adventure/campaign-zero-showcase.ts';
import type { CoreSaveData } from '../src/types.ts';
import type { CompletionCondition } from '../src/types/world-metadata.ts';
import type { CanonicalSaveRecord } from './canonical-save.ts';

interface PlayerQuestConditionStatus extends CompletionCondition {
  met: boolean;
}

interface PlayerQuestStatus {
  completable: boolean;
  conditions: PlayerQuestConditionStatus[];
}

export type PlayerGameProjection = CoreSaveData & {
  inventorySlotLimit: number;
  characterStats: PlayerCharacterStats;
  questStatuses: Record<string, PlayerQuestStatus>;
  /** Memories the player may generate in the current adventure; Campaign 0 unlocks them along its showcase. */
  mediaUnlocked: Record<'image' | 'video', boolean>;
};

export type PlayerRecordProjection = Omit<CanonicalSaveRecord, 'game'> & {
  game: PlayerGameProjection;
};

export function projectPlayerGame(game: CoreSaveData): PlayerGameProjection {
  const characterStats = calculatePlayerCharacterStats(game);
  const questStatuses = Object.fromEntries(game.dynamicQuests.quests.map((quest) => [
    quest.id,
    {
      completable: isQuestCompletable(
        quest,
        game.player,
        game.inventory,
        game.narrative,
        game.flags,
        game.dynamicQuests.enemyDefeats?.[quest.id],
      ),
      conditions: quest.completionConditions.map((condition) => ({
        ...condition,
        met: evaluateCondition(
          condition,
          game.player,
          game.inventory,
          game.narrative,
          game.flags,
          game.dynamicQuests.enemyDefeats?.[quest.id],
        ),
      })),
    },
  ]));

  const adventure = game.adventure;
  const mediaUnlocked = {
    image: !!adventure && adventureMediaUnlocked(adventure, 'image'),
    video: !!adventure && adventureMediaUnlocked(adventure, 'video'),
  };
  return { ...game, inventorySlotLimit: INVENTORY_SLOT_LIMIT, characterStats, questStatuses, mediaUnlocked };
}

export function projectPlayerRecord(record: CanonicalSaveRecord): PlayerRecordProjection {
  return { ...record, game: projectPlayerGame(record.game) };
}
