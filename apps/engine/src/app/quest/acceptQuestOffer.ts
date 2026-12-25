import type {
  CompletionCondition,
  WorldMetaQuestReward,
} from '../../types/world-metadata.ts';
import type { CoreSaveData, QuestOfferPayload } from '../../types.ts';
import type { DynamicQuest, DynamicQuestObjective } from '../../campaign-types.ts';
import { registerDynamicQuest, activateDynamicQuest } from '../../quest-engine.ts';

interface AcceptQuestOfferOptions {
  save: CoreSaveData;
  offer: QuestOfferPayload;
  persist?: () => void;
}

interface AcceptQuestOfferResult {
  accepted: boolean;
  questId?: string;
  message: string;
}

export function acceptQuestOffer(options: AcceptQuestOfferOptions): AcceptQuestOfferResult {
  const { save, offer, persist } = options;

  const objectives: DynamicQuestObjective[] = (offer.objectives ?? []).map((obj, index) => {
    if (typeof obj === 'string') {
      return { id: `obj-${index + 1}`, description: obj };
    }
    return obj;
  });

  const rewards: WorldMetaQuestReward[] = (offer.rewards ?? []).map((reward) => ({
    type: reward.type,
    id: reward.id,
    amount: reward.amount,
  }));

  const completionConditions: CompletionCondition[] = offer.completionConditions.map((condition) => ({
    type: condition.type,
    target: condition.target,
    operator: condition.operator,
    value: condition.value,
    count: condition.count,
  }));

  const dynamicQuest: DynamicQuest = {
    id: offer.id,
    name: offer.name,
    description: offer.description,
    category: offer.category ?? 'side',
    giver: offer.giver,
    location: offer.location,
    campaignId: offer.campaignId,
    objectives,
    rewards,
    completionConditions,
    createdAt: new Date().toISOString(),
  };

  registerDynamicQuest(save.dynamicQuests, dynamicQuest);
  const activated = activateDynamicQuest(save.dynamicQuests, dynamicQuest.id);

  persist?.();

  return {
    accepted: activated,
    questId: dynamicQuest.id,
    message: activated
      ? `Quest accepted: ${offer.name}`
      : `Quest already active/completed: ${offer.name}`,
  };
}
