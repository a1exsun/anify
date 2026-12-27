import type { AdventureResolution } from '../src/types.ts';

export type ToolResult = Record<string, unknown>;
export const QUEST_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function objectParam(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function stringArg(value: unknown, defaultValue: string): string {
  return typeof value === 'string' && value.trim() ? value.trim() : defaultValue;
}

export function requiredString(value: unknown, name: string): string {
  const cleaned = stringArg(value, '').trim();
  if (!cleaned) {
    throw new Error(`${name} is required.`);
  }
  return cleaned;
}

export function languageArg(value: unknown): 'en' | 'zh' {
  return value === 'en' ? 'en' : 'zh';
}

export function integerArg(value: unknown, name: string): number {
  if (!Number.isInteger(value)) {
    throw new Error(`${name} must be an integer.`);
  }
  return value as number;
}

export function optionalStringArray(value: unknown, name: string): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    throw new Error(`${name} must be an array of non-empty strings.`);
  }
  const strings = value.map((entry, index) => requiredString(entry, `${name}[${index}]`));
  if (new Set(strings).size !== strings.length) {
    throw new Error(`${name} must not contain duplicates.`);
  }
  return strings;
}

export function optionalItemGrants(
  value: unknown,
  name: string,
): AdventureResolution['items'] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    throw new Error(`${name} must be an array of world item grants.`);
  }
  return value.map((entry, index) => {
    const item = objectParam(entry);
    const supported = new Set(['itemId', 'quantity', 'name', 'description', 'icon']);
    const unexpected = Object.keys(item).filter((key) => !supported.has(key));
    if (unexpected.length > 0) {
      throw new Error(`${name}[${index}] contains unsupported fields: ${unexpected.join(', ')}.`);
    }
    const quantity = integerArg(item.quantity, `${name}[${index}].quantity`);
    if (quantity < 1) {
      throw new Error(`${name}[${index}].quantity must be a positive integer.`);
    }
    // The GM writes this and the player's browser loads it, so it may only name our own files. Web shows anything but a path as text.
    if (item.icon !== undefined && !(
      /^\/r2\/(?!\S*\.\.)\S+$/u.test(String(item.icon))
      || (/\p{Extended_Pictographic}/u.test(String(item.icon)) && [...new Intl.Segmenter().segment(String(item.icon))].length === 1)
    )) {
      throw new Error(`${name}[${index}].icon must be a /r2/ path or a single emoji; omit it when unknown.`);
    }
    const itemId = requiredString(item.itemId, `${name}[${index}].itemId`);
    // Web dispatches `inventory.drop <itemId>` as a whitespace-separated command.
    if (/\s/u.test(itemId)) {
      throw new Error(`${name}[${index}].itemId must not contain spaces. Join its words with hyphens, for example "old-lamp", and put the readable name in name.`);
    }
    return {
      itemId,
      quantity,
      name: item.name === undefined ? undefined : requiredString(item.name, `${name}[${index}].name`),
      description: item.description === undefined
        ? undefined
        : requiredString(item.description, `${name}[${index}].description`),
      icon: item.icon === undefined ? undefined : requiredString(item.icon, `${name}[${index}].icon`),
    };
  });
}

export function optionalQuestOffers(
  value: unknown,
  name: string,
): AdventureResolution['questOffers'] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    throw new Error(`${name} must be an array of quest offers.`);
  }
  const offers = value.map((entry, offerIndex) => {
    const offerName = `${name}[${offerIndex}]`;
    const offer = objectParam(entry);
    const supportedOfferFields = new Set([
      'id',
      'name',
      'description',
      'category',
      'giver',
      'location',
      'campaignId',
      'objectives',
      'rewards',
      'completionConditions',
    ]);
    const unsupportedOfferFields = Object.keys(offer).filter((key) => !supportedOfferFields.has(key));
    if (unsupportedOfferFields.length > 0) {
      throw new Error(`${offerName} contains unsupported fields: ${unsupportedOfferFields.join(', ')}.`);
    }
    const questId = requiredString(offer.id, `${offerName}.id`);
    // Web dispatches `quest.offer-accept <id>` as a whitespace-separated command.
    if (!QUEST_ID_PATTERN.test(questId)) {
      throw new Error(`${offerName}.id must be lowercase-hyphenated, for example "missing-courier".`);
    }

    let category: 'main' | 'side' | undefined;
    if (offer.category !== undefined) {
      if (offer.category !== 'main' && offer.category !== 'side') {
        throw new Error(`${offerName}.category must be main or side.`);
      }
      category = offer.category;
    }

    let objectives: NonNullable<AdventureResolution['questOffers']>[number]['objectives'];
    if (offer.objectives !== undefined) {
      if (!Array.isArray(offer.objectives)) {
        throw new Error(`${offerName}.objectives must be an array.`);
      }
      objectives = offer.objectives.map((entry, objectiveIndex) => {
        const objectiveName = `${offerName}.objectives[${objectiveIndex}]`;
        if (typeof entry === 'string') return requiredString(entry, objectiveName);
        const objective = objectParam(entry);
        const unsupportedObjectiveFields = Object.keys(objective)
          .filter((key) => key !== 'id' && key !== 'description');
        if (unsupportedObjectiveFields.length > 0) {
          throw new Error(`${objectiveName} contains unsupported fields: ${unsupportedObjectiveFields.join(', ')}.`);
        }
        return {
          id: requiredString(objective.id, `${objectiveName}.id`),
          description: requiredString(objective.description, `${objectiveName}.description`),
        };
      });
    }

    let rewards: NonNullable<AdventureResolution['questOffers']>[number]['rewards'];
    if (offer.rewards !== undefined) {
      if (!Array.isArray(offer.rewards)) {
        throw new Error(`${offerName}.rewards must be an array.`);
      }
      rewards = offer.rewards.map((entry, rewardIndex) => {
        const rewardName = `${offerName}.rewards[${rewardIndex}]`;
        const reward = objectParam(entry);
        const unsupportedRewardFields = Object.keys(reward)
          .filter((key) => key !== 'type' && key !== 'id' && key !== 'amount');
        if (unsupportedRewardFields.length > 0) {
          throw new Error(`${rewardName} contains unsupported fields: ${unsupportedRewardFields.join(', ')}.`);
        }
        if (
          reward.type !== 'exp'
          && reward.type !== 'gold'
          && reward.type !== 'item'
          && reward.type !== 'equipment'
          && reward.type !== 'skill'
        ) {
          throw new Error(`${rewardName}.type is invalid.`);
        }
        const amount = integerArg(reward.amount, `${rewardName}.amount`);
        if (amount < 1) throw new Error(`${rewardName}.amount must be a positive integer.`);
        const id = reward.id === undefined ? undefined : requiredString(reward.id, `${rewardName}.id`);
        if ((reward.type === 'item' || reward.type === 'equipment' || reward.type === 'skill') && !id) {
          throw new Error(`${rewardName}.id is required for ${reward.type} rewards.`);
        }
        return { type: reward.type, amount, ...(id ? { id } : {}) };
      });
    }

    if (!Array.isArray(offer.completionConditions) || offer.completionConditions.length === 0) {
      throw new Error(`${offerName}.completionConditions must list at least one condition Engine can evaluate, such as a flag_set flag the GM commits when the fiction completes the quest.`);
    }
    const completionConditions: NonNullable<AdventureResolution['questOffers']>[number]['completionConditions'] = offer.completionConditions.map((entry, conditionIndex) => {
      const conditionName = `${offerName}.completionConditions[${conditionIndex}]`;
      const condition = objectParam(entry);
      const unsupportedConditionFields = Object.keys(condition)
        .filter((key) => !['type', 'target', 'operator', 'value', 'count'].includes(key));
      if (unsupportedConditionFields.length > 0) {
        throw new Error(`${conditionName} contains unsupported fields: ${unsupportedConditionFields.join(', ')}.`);
      }
      if (
        condition.type !== 'item_acquired'
        && condition.type !== 'stat_condition'
        && condition.type !== 'adventure_completed'
        && condition.type !== 'enemy_defeated'
        && condition.type !== 'flag_set'
      ) {
        throw new Error(`${conditionName}.type is invalid.`);
      }
      let operator: '>=' | '<=' | '==' | '>' | undefined;
      if (condition.operator !== undefined) {
        if (
          condition.operator !== '>='
          && condition.operator !== '<='
          && condition.operator !== '=='
          && condition.operator !== '>'
        ) {
          throw new Error(`${conditionName}.operator is invalid.`);
        }
        operator = condition.operator;
      }
      let conditionValue: number | undefined;
      if (condition.value !== undefined) {
        if (typeof condition.value !== 'number' || !Number.isFinite(condition.value)) {
          throw new Error(`${conditionName}.value must be a finite number.`);
        }
        conditionValue = condition.value;
      }
      let count: number | undefined;
      if (condition.count !== undefined) {
        count = integerArg(condition.count, `${conditionName}.count`);
        if (count < 1) throw new Error(`${conditionName}.count must be a positive integer.`);
      }
      return {
        type: condition.type,
        target: requiredString(condition.target, `${conditionName}.target`),
        ...(operator ? { operator } : {}),
        ...(conditionValue !== undefined ? { value: conditionValue } : {}),
        ...(count !== undefined ? { count } : {}),
      };
    });

    const optionalString = (field: 'giver' | 'location' | 'campaignId') => (
      offer[field] === undefined ? undefined : requiredString(offer[field], `${offerName}.${field}`)
    );
    const giver = optionalString('giver');
    const location = optionalString('location');
    const campaignId = optionalString('campaignId');
    return {
      id: questId,
      name: requiredString(offer.name, `${offerName}.name`),
      description: requiredString(offer.description, `${offerName}.description`),
      ...(category ? { category } : {}),
      ...(giver ? { giver } : {}),
      ...(location ? { location } : {}),
      ...(campaignId ? { campaignId } : {}),
      ...(objectives ? { objectives } : {}),
      ...(rewards ? { rewards } : {}),
      completionConditions,
    };
  });
  const ids = offers.map((offer) => offer.id);
  if (new Set(ids).size !== ids.length) {
    throw new Error(`${name} must not contain duplicate quest ids.`);
  }
  return offers;
}
