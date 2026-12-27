import { INVENTORY_SLOT_LIMIT } from '../src/app/actions/inventory.ts';
import { evaluateCondition, isQuestCompletable } from '../src/quest-engine.ts';
import {
  calculatePlayerCharacterStats,
  type PlayerCharacterStats,
} from '../src/character-stats.ts';
import { KvDataProvider } from '../src/adapters/server/KvDataProvider.ts';
import { adventureMediaUnlocked } from '../src/app/adventure/prologue.ts';
import type { CoreSaveData } from '../src/types.ts';
import type { CompletionCondition, WorldMetadata } from '@anify/module-contract';
import type { CanonicalSaveRecord } from './canonical-save.ts';

interface PlayerQuestConditionStatus extends CompletionCondition {
  met: boolean;
}

interface PlayerQuestStatus {
  completable: boolean;
  conditions: PlayerQuestConditionStatus[];
}

type PlayerGameProjection = CoreSaveData & {
  inventorySlotLimit: number;
  characterStats: PlayerCharacterStats;
  questStatuses: Record<string, PlayerQuestStatus>;
  /** Memories the player may generate in the current adventure; the prologue unlocks them step by step. */
  mediaUnlocked: Record<'image' | 'video', boolean>;
};

export type PlayerRecordProjection = Omit<CanonicalSaveRecord, 'game'> & {
  game: PlayerGameProjection;
};

/** @internal Exported only for focused projection tests. */
export function projectPlayerGame(game: CoreSaveData, world?: WorldMetadata): PlayerGameProjection {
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
    image: !!adventure && adventureMediaUnlocked(world, adventure, 'image'),
    video: !!adventure && adventureMediaUnlocked(world, adventure, 'video'),
  };
  return { ...game, inventorySlotLimit: INVENTORY_SLOT_LIMIT, characterStats, questStatuses, mediaUnlocked };
}

export async function projectPlayerRecord(record: CanonicalSaveRecord, worldData: KVNamespace): Promise<PlayerRecordProjection> {
  const { adventure, worldId, language } = record.game;
  // Only a prologue needs its world. While that cannot be read, its memories stay locked and the save stays readable.
  const world = adventure && adventure.prologueStep !== null
    ? await new KvDataProvider(worldData).loadWorld(worldId, language).catch(() => undefined) : undefined;
  return { ...record, game: projectPlayerGame(record.game, world) };
}
