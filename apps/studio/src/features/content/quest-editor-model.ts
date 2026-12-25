import type { JsonObject } from './types'

export const QUEST_CATEGORIES = ['main', 'side', 'daily'] as const
export const QUEST_OBJECTIVE_TYPES = [
  'kill',
  'collect',
  'talk',
  'explore',
  'custom',
] as const
export const QUEST_REWARD_TYPES = [
  'exp',
  'gold',
  'item',
  'equipment',
  'skill',
] as const
export const COMPLETION_CONDITION_TYPES = [
  'item_acquired',
  'stat_condition',
  'adventure_completed',
  'enemy_defeated',
  'flag_set',
] as const
export const CONDITION_OPERATORS = ['>=', '<=', '==', '>'] as const
export const QUEST_LEVEL_RANGE = { min: 1, max: 100 } as const
export const QUEST_REWARD_RANGE = { min: 1, max: 999_999 } as const

export type QuestObjective = JsonObject & {
  id: string
  description: string
  type: string
  count: number
}

export type QuestReward = JsonObject & {
  type: string
  amount: number
}

export type CompletionConditionRecord = JsonObject & {
  type: string
  target: string
}

export type QuestRecord = JsonObject & {
  id: string
  objectives: QuestObjective[]
  rewards: QuestReward[]
  completionConditions?: CompletionConditionRecord[]
}

export type QuestCollection = {
  zh: QuestRecord[]
  en: QuestRecord[]
}

export type QuestSharedPatch = Partial<{
  category: string
  level: number
  giver: string | undefined
  location: string | undefined
  prerequisites: string[] | undefined
  completionConditions: CompletionConditionRecord[] | undefined
  nextQuest: string | undefined
}>

export type QuestLocalizedPatch = Partial<{
  name: string
  description: string
}>

export type ObjectiveSharedPatch = Partial<{
  id: string
  type: string
  target: string | undefined
  count: number
}>

export type CompletionConditionPatch = Partial<{
  type: string
  target: string
  operator: string | undefined
  value: number | undefined
  count: number | undefined
}>

type ParsedQuestCollection =
  | { collection: QuestCollection; error: null }
  | { collection: null; error: string }

type QuestValidationSeverity = 'error' | 'warning'

export type QuestValidationIssue = {
  severity: QuestValidationSeverity
  questId: string
  path: string
  message: string
}

type QuestValidationReferences = Partial<{
  areaIds: string[]
  characterIds: string[]
  enemyIds: string[]
  itemIds: string[]
  equipmentIds: string[]
  abilityIds: string[]
}>

function isJsonObject(value: unknown): value is JsonObject {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function parseObjectives(
  value: unknown,
  locale: 'Chinese' | 'English',
  questIndex: number
): QuestObjective[] {
  if (!Array.isArray(value)) {
    throw new Error(`${locale} quest ${questIndex + 1} needs objectives.`)
  }
  const ids = new Set<string>()
  return value.map((entry, index) => {
    if (!isJsonObject(entry)) {
      throw new Error(
        `${locale} quest ${questIndex + 1} objective ${index + 1} must be an object.`
      )
    }
    if (typeof entry.id !== 'string' || !entry.id.trim()) {
      throw new Error(
        `${locale} quest ${questIndex + 1} objective ${index + 1} needs a non-empty id.`
      )
    }
    if (
      typeof entry.description !== 'string' ||
      typeof entry.type !== 'string' ||
      typeof entry.count !== 'number' ||
      !Number.isFinite(entry.count)
    ) {
      throw new Error(
        `${locale} quest ${questIndex + 1} objective ${index + 1} needs description, type, and numeric count.`
      )
    }
    const id = entry.id.trim()
    if (ids.has(id)) {
      throw new Error(
        `${locale} quest ${questIndex + 1} has duplicate objective id "${id}".`
      )
    }
    ids.add(id)
    return {
      ...entry,
      id,
      description: entry.description,
      type: entry.type,
      count: entry.count,
    }
  })
}

function parseRewards(
  value: unknown,
  locale: 'Chinese' | 'English',
  questIndex: number
): QuestReward[] {
  if (!Array.isArray(value)) {
    throw new Error(`${locale} quest ${questIndex + 1} needs rewards.`)
  }
  return value.map((entry, index) => {
    if (!isJsonObject(entry)) {
      throw new Error(
        `${locale} quest ${questIndex + 1} reward ${index + 1} must be an object.`
      )
    }
    if (
      typeof entry.type !== 'string' ||
      typeof entry.amount !== 'number' ||
      !Number.isFinite(entry.amount)
    ) {
      throw new Error(
        `${locale} quest ${questIndex + 1} reward ${index + 1} needs type and numeric amount.`
      )
    }
    return {
      ...entry,
      type: entry.type,
      amount: entry.amount,
    }
  })
}

function parseCompletionConditions(
  value: unknown,
  locale: 'Chinese' | 'English',
  questIndex: number
): CompletionConditionRecord[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) {
    throw new Error(
      `${locale} quest ${questIndex + 1} completionConditions must be an array.`
    )
  }
  return value.map((entry, index) => {
    if (
      !isJsonObject(entry) ||
      typeof entry.type !== 'string' ||
      typeof entry.target !== 'string'
    ) {
      throw new Error(
        `${locale} quest ${questIndex + 1} completion condition ${index + 1} needs type and target.`
      )
    }
    return {
      ...entry,
      type: entry.type,
      target: entry.target,
    }
  })
}

function parseLocaleQuests(
  text: string,
  locale: 'Chinese' | 'English'
): QuestRecord[] {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON'
    throw new Error(`${locale} quests JSON is invalid: ${message}`)
  }
  if (!Array.isArray(value)) {
    throw new Error(`${locale} quests must be a JSON array.`)
  }
  const ids = new Set<string>()
  return value.map((entry, index) => {
    if (!isJsonObject(entry)) {
      throw new Error(`${locale} quest ${index + 1} must be an object.`)
    }
    if (typeof entry.id !== 'string' || !entry.id.trim()) {
      throw new Error(`${locale} quest ${index + 1} needs a non-empty id.`)
    }
    const id = entry.id.trim()
    if (ids.has(id)) {
      throw new Error(`${locale} quests contain duplicate id "${id}".`)
    }
    ids.add(id)
    const quest: QuestRecord = {
      ...entry,
      id,
      objectives: parseObjectives(entry.objectives, locale, index),
      rewards: parseRewards(entry.rewards, locale, index),
    }
    const completionConditions = parseCompletionConditions(
      entry.completionConditions,
      locale,
      index
    )
    if (completionConditions) quest.completionConditions = completionConditions
    return quest
  })
}

export function parseQuestCollection(
  zhText: string,
  enText: string
): ParsedQuestCollection {
  try {
    const zh = parseLocaleQuests(zhText, 'Chinese')
    const en = parseLocaleQuests(enText, 'English')
    const zhIds = zh.map((quest) => quest.id)
    const enIds = en.map((quest) => quest.id)
    if (
      zhIds.length !== enIds.length ||
      zhIds.some((id, index) => id !== enIds[index])
    ) {
      return {
        collection: null,
        error:
          'The Chinese and English quests must have the same IDs in the same order. Fix them in JSON mode.',
      }
    }
    for (let index = 0; index < zh.length; index += 1) {
      const zhObjectiveIds = zh[index].objectives.map(
        (objective) => objective.id
      )
      const enObjectiveIds = en[index].objectives.map(
        (objective) => objective.id
      )
      if (
        zhObjectiveIds.length !== enObjectiveIds.length ||
        zhObjectiveIds.some(
          (id, objectiveIndex) => id !== enObjectiveIds[objectiveIndex]
        )
      ) {
        return {
          collection: null,
          error: `Quest "${zh[index].id}" needs the same objective IDs in the same order in Chinese and English.`,
        }
      }
      if (zh[index].rewards.length !== en[index].rewards.length) {
        return {
          collection: null,
          error: `Quest "${zh[index].id}" needs the same number of rewards in Chinese and English.`,
        }
      }
      if (
        (zh[index].completionConditions?.length ?? 0) !==
        (en[index].completionConditions?.length ?? 0)
      ) {
        return {
          collection: null,
          error: `Quest "${zh[index].id}" needs the same number of completion conditions in Chinese and English.`,
        }
      }
    }
    return { collection: { zh, en }, error: null }
  } catch (error) {
    return {
      collection: null,
      error: error instanceof Error ? error.message : 'Quests JSON is invalid.',
    }
  }
}

function sameValue(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right)
}

function nonEmptyString(record: JsonObject, key: string): boolean {
  return typeof record[key] === 'string' && record[key].trim().length > 0
}

function addIssue(
  issues: QuestValidationIssue[],
  severity: QuestValidationSeverity,
  questId: string,
  path: string,
  message: string
) {
  issues.push({ severity, questId, path, message })
}

function validateReference(
  issues: QuestValidationIssue[],
  questId: string,
  path: string,
  value: unknown,
  values: string[] | undefined,
  label: string
) {
  if (
    values &&
    typeof value === 'string' &&
    value.trim() &&
    !values.includes(value)
  ) {
    addIssue(
      issues,
      'warning',
      questId,
      path,
      `${label} “${value}” does not exist. Add it before publishing.`
    )
  }
}

export function validateQuestCollection(
  collection: QuestCollection,
  references: QuestValidationReferences = {}
): QuestValidationIssue[] {
  const issues: QuestValidationIssue[] = []
  const questIds = collection.zh.map((quest) => quest.id)
  const catalogIds = [
    ...new Set([
      ...(references.itemIds ?? []),
      ...(references.equipmentIds ?? []),
    ]),
  ]
  const sharedQuestFields = [
    'category',
    'level',
    'giver',
    'location',
    'prerequisites',
    'nextQuest',
  ] as const

  for (let questIndex = 0; questIndex < collection.zh.length; questIndex += 1) {
    const zhQuest = collection.zh[questIndex]
    const enQuest = collection.en[questIndex]
    if (!enQuest) continue
    const questId = zhQuest.id

    for (const [locale, quest] of [
      ['Chinese', zhQuest],
      ['English', enQuest],
    ] as const) {
      if (!nonEmptyString(quest, 'name')) {
        addIssue(
          issues,
          'error',
          questId,
          `${locale}.name`,
          `Enter the ${locale} name.`
        )
      }
      if (!nonEmptyString(quest, 'description')) {
        addIssue(
          issues,
          'error',
          questId,
          `${locale}.description`,
          `Enter the ${locale} description.`
        )
      }
    }

    for (const field of sharedQuestFields) {
      if (!sameValue(zhQuest[field], enQuest[field])) {
        addIssue(
          issues,
          'error',
          questId,
          field,
          `Use the same ${field} in Chinese and English.`
        )
      }
    }

    if (!QUEST_CATEGORIES.includes(zhQuest.category as never)) {
      addIssue(
        issues,
        'error',
        questId,
        'category',
        `Category must be one of ${QUEST_CATEGORIES.join(', ')}.`
      )
    }
    if (
      typeof zhQuest.level !== 'number' ||
      !Number.isInteger(zhQuest.level) ||
      zhQuest.level < QUEST_LEVEL_RANGE.min ||
      zhQuest.level > QUEST_LEVEL_RANGE.max
    ) {
      addIssue(
        issues,
        'error',
        questId,
        'level',
        `Level must be a whole number from ${QUEST_LEVEL_RANGE.min} to ${QUEST_LEVEL_RANGE.max}.`
      )
    }
    validateReference(
      issues,
      questId,
      'giver',
      zhQuest.giver,
      references.characterIds,
      'Character ID'
    )
    validateReference(
      issues,
      questId,
      'location',
      zhQuest.location,
      references.areaIds,
      'Area ID'
    )
    validateReference(
      issues,
      questId,
      'nextQuest',
      zhQuest.nextQuest,
      questIds,
      'Quest ID'
    )
    if (Array.isArray(zhQuest.prerequisites)) {
      const prerequisites = zhQuest.prerequisites.filter(
        (value): value is string => typeof value === 'string'
      )
      if (new Set(prerequisites).size !== prerequisites.length) {
        addIssue(
          issues,
          'error',
          questId,
          'prerequisites',
          'Prerequisite quest IDs must not repeat.'
        )
      }
      for (const prerequisite of prerequisites) {
        validateReference(
          issues,
          questId,
          'prerequisites',
          prerequisite,
          questIds,
          'Quest ID'
        )
      }
    }

    if (zhQuest.objectives.length === 0) {
      addIssue(
        issues,
        'warning',
        questId,
        'objectives',
        'This quest has no objectives yet.'
      )
    }
    for (
      let objectiveIndex = 0;
      objectiveIndex < zhQuest.objectives.length;
      objectiveIndex += 1
    ) {
      const zhObjective = zhQuest.objectives[objectiveIndex]
      const enObjective = enQuest.objectives[objectiveIndex]
      const path = `objectives.${zhObjective.id}`
      if (!enObjective) continue

      if (!zhObjective.description.trim()) {
        addIssue(
          issues,
          'error',
          questId,
          `${path}.Chinese.description`,
          `Enter the Chinese description of objective “${zhObjective.id}”.`
        )
      }
      if (!enObjective.description.trim()) {
        addIssue(
          issues,
          'error',
          questId,
          `${path}.English.description`,
          `Enter the English description of objective “${zhObjective.id}”.`
        )
      }
      for (const field of ['id', 'type', 'target', 'count'] as const) {
        if (!sameValue(zhObjective[field], enObjective[field])) {
          addIssue(
            issues,
            'error',
            questId,
            `${path}.${field}`,
            `Use the same objective ${field} in Chinese and English.`
          )
        }
      }
      if (!QUEST_OBJECTIVE_TYPES.includes(zhObjective.type as never)) {
        addIssue(
          issues,
          'error',
          questId,
          `${path}.type`,
          `Objective type “${zhObjective.type}” is not supported.`
        )
      }
      if (!Number.isInteger(zhObjective.count) || zhObjective.count < 1) {
        addIssue(
          issues,
          'error',
          questId,
          `${path}.count`,
          'Objective count must be a whole number of at least 1.'
        )
      }
      const target = zhObjective.target
      if (
        ['kill', 'collect', 'talk', 'explore'].includes(zhObjective.type) &&
        (typeof target !== 'string' || !target.trim())
      ) {
        addIssue(
          issues,
          'error',
          questId,
          `${path}.target`,
          `Objective type “${zhObjective.type}” needs a target ID.`
        )
      }
      const targetValues =
        zhObjective.type === 'kill'
          ? references.enemyIds
          : zhObjective.type === 'collect'
            ? catalogIds
            : zhObjective.type === 'talk'
              ? references.characterIds
              : zhObjective.type === 'explore'
                ? references.areaIds
                : undefined
      validateReference(
        issues,
        questId,
        `${path}.target`,
        target,
        targetValues,
        'Objective target'
      )
    }

    if (!sameValue(zhQuest.rewards, enQuest.rewards)) {
      addIssue(
        issues,
        'error',
        questId,
        'rewards',
        'Use the same rewards in Chinese and English.'
      )
    }
    for (
      let rewardIndex = 0;
      rewardIndex < zhQuest.rewards.length;
      rewardIndex += 1
    ) {
      const reward = zhQuest.rewards[rewardIndex]
      const path = `rewards.${rewardIndex + 1}`
      if (!QUEST_REWARD_TYPES.includes(reward.type as never)) {
        addIssue(
          issues,
          'error',
          questId,
          `${path}.type`,
          `Reward type “${reward.type}” is not supported.`
        )
      }
      if (
        !Number.isInteger(reward.amount) ||
        reward.amount < QUEST_REWARD_RANGE.min ||
        reward.amount > QUEST_REWARD_RANGE.max
      ) {
        addIssue(
          issues,
          'error',
          questId,
          `${path}.amount`,
          `Reward amount must be a whole number from ${QUEST_REWARD_RANGE.min} to ${QUEST_REWARD_RANGE.max}.`
        )
      }
      const rewardId = reward.id
      const rewardValues =
        reward.type === 'item'
          ? references.itemIds
          : reward.type === 'equipment'
            ? references.equipmentIds
            : reward.type === 'skill'
              ? references.abilityIds
              : undefined
      if (
        ['item', 'equipment', 'skill'].includes(reward.type) &&
        (typeof rewardId !== 'string' || !rewardId.trim())
      ) {
        addIssue(
          issues,
          'error',
          questId,
          `${path}.id`,
          `Reward type “${reward.type}” needs an ID.`
        )
      }
      validateReference(
        issues,
        questId,
        `${path}.id`,
        rewardId,
        rewardValues,
        'Reward ID'
      )
    }

    if (
      !sameValue(zhQuest.completionConditions, enQuest.completionConditions)
    ) {
      addIssue(
        issues,
        'error',
        questId,
        'completionConditions',
        'Use the same completion conditions in Chinese and English.'
      )
    }
    const conditions = zhQuest.completionConditions ?? []
    if (conditions.length === 0) {
      addIssue(
        issues,
        'warning',
        questId,
        'completionConditions',
        'Without completion conditions, the objectives decide when the quest is complete. A custom objective needs a condition.'
      )
    }
    for (
      let conditionIndex = 0;
      conditionIndex < conditions.length;
      conditionIndex += 1
    ) {
      const condition = conditions[conditionIndex]
      const path = `completionConditions.${conditionIndex + 1}`
      if (!COMPLETION_CONDITION_TYPES.includes(condition.type as never)) {
        addIssue(
          issues,
          'error',
          questId,
          `${path}.type`,
          `Completion condition type “${condition.type}” is not supported.`
        )
      }
      if (!condition.target.trim()) {
        addIssue(
          issues,
          'error',
          questId,
          `${path}.target`,
          'Enter the target of the completion condition.'
        )
      }
      if (
        condition.operator !== undefined &&
        !CONDITION_OPERATORS.includes(condition.operator as never)
      ) {
        addIssue(
          issues,
          'error',
          questId,
          `${path}.operator`,
          `Operator “${condition.operator}” is not supported.`
        )
      }
      if (
        condition.value !== undefined &&
        (typeof condition.value !== 'number' ||
          !Number.isInteger(condition.value))
      ) {
        addIssue(
          issues,
          'error',
          questId,
          `${path}.value`,
          'Condition value must be a whole number.'
        )
      }
      if (
        condition.count !== undefined &&
        (typeof condition.count !== 'number' ||
          !Number.isInteger(condition.count) ||
          condition.count < 1)
      ) {
        addIssue(
          issues,
          'error',
          questId,
          `${path}.count`,
          'Condition count must be a whole number of at least 1.'
        )
      }
      const conditionValues =
        condition.type === 'item_acquired'
          ? catalogIds
          : condition.type === 'enemy_defeated'
            ? references.enemyIds
            : condition.type === 'adventure_completed'
              ? references.areaIds
              : undefined
      validateReference(
        issues,
        questId,
        `${path}.target`,
        condition.target,
        conditionValues,
        'Condition target'
      )
    }
  }

  return issues
}

export function normalizeQuestInteger(
  input: string,
  range: { min: number; max: number }
): number {
  const value = Number(input)
  if (!Number.isFinite(value)) return range.min
  return Math.min(range.max, Math.max(range.min, Math.trunc(value)))
}

function nextId(used: string[], prefix: string): string {
  const ids = new Set(used)
  if (!ids.has(prefix)) return prefix
  let suffix = 2
  while (ids.has(`${prefix}-${suffix}`)) suffix += 1
  return `${prefix}-${suffix}`
}

function emptyQuest(id: string): QuestRecord {
  return {
    id,
    name: '',
    description: '',
    category: 'side',
    level: 1,
    objectives: [],
    rewards: [],
  }
}

export function addQuestPair(collection: QuestCollection): {
  collection: QuestCollection
  id: string
} {
  const id = nextId(
    collection.zh.map((quest) => quest.id),
    'new-quest'
  )
  return {
    id,
    collection: {
      zh: [...collection.zh, emptyQuest(id)],
      en: [...collection.en, emptyQuest(id)],
    },
  }
}

function applyPatch(
  quest: QuestRecord,
  patch: QuestSharedPatch | QuestLocalizedPatch
): QuestRecord {
  const next = { ...quest }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete next[key]
    else next[key] = value
  }
  return next
}

export function updateQuestPair(
  collection: QuestCollection,
  id: string,
  patches: {
    shared?: QuestSharedPatch
    zh?: QuestLocalizedPatch
    en?: QuestLocalizedPatch
  }
): QuestCollection {
  return {
    zh: collection.zh.map((quest) =>
      quest.id === id
        ? applyPatch(applyPatch(quest, patches.shared ?? {}), patches.zh ?? {})
        : quest
    ),
    en: collection.en.map((quest) =>
      quest.id === id
        ? applyPatch(applyPatch(quest, patches.shared ?? {}), patches.en ?? {})
        : quest
    ),
  }
}

export function renameQuestPair(
  collection: QuestCollection,
  currentId: string,
  nextIdInput: string
): QuestCollection {
  const nextId = nextIdInput.trim()
  if (!nextId) throw new Error('Quest ID cannot be empty.')
  if (
    nextId !== currentId &&
    collection.zh.some((quest) => quest.id === nextId)
  ) {
    throw new Error(`Quest ID "${nextId}" already exists.`)
  }
  return {
    zh: collection.zh.map((quest) =>
      quest.id === currentId ? { ...quest, id: nextId } : quest
    ),
    en: collection.en.map((quest) =>
      quest.id === currentId ? { ...quest, id: nextId } : quest
    ),
  }
}

export function deleteQuestPair(
  collection: QuestCollection,
  id: string
): QuestCollection {
  return {
    zh: collection.zh.filter((quest) => quest.id !== id),
    en: collection.en.filter((quest) => quest.id !== id),
  }
}

export function addObjectivePair(
  collection: QuestCollection,
  questId: string
): QuestCollection {
  const quest = collection.zh.find((entry) => entry.id === questId)
  if (!quest) return collection
  const id = nextId(
    quest.objectives.map((objective) => objective.id),
    'objective'
  )
  const objective: QuestObjective = {
    id,
    description: '',
    type: 'custom',
    count: 1,
  }
  return {
    zh: collection.zh.map((entry) =>
      entry.id === questId
        ? { ...entry, objectives: [...entry.objectives, objective] }
        : entry
    ),
    en: collection.en.map((entry) =>
      entry.id === questId
        ? {
            ...entry,
            objectives: [...entry.objectives, { ...objective }],
          }
        : entry
    ),
  }
}

export function updateObjectivePair(
  collection: QuestCollection,
  questId: string,
  objectiveIndex: number,
  patches: {
    shared?: ObjectiveSharedPatch
    zhDescription?: string
    enDescription?: string
  }
): QuestCollection {
  const update = (quest: QuestRecord, locale: 'zh' | 'en'): QuestRecord => ({
    ...quest,
    objectives: quest.objectives.map((objective, index) => {
      if (index !== objectiveIndex) return objective
      const next = { ...objective }
      for (const [key, value] of Object.entries(patches.shared ?? {})) {
        if (value === undefined) delete next[key]
        else next[key] = value
      }
      const description =
        locale === 'zh' ? patches.zhDescription : patches.enDescription
      if (description !== undefined) next.description = description
      return next
    }),
  })
  return {
    zh: collection.zh.map((quest) =>
      quest.id === questId ? update(quest, 'zh') : quest
    ),
    en: collection.en.map((quest) =>
      quest.id === questId ? update(quest, 'en') : quest
    ),
  }
}

export function renameObjectivePair(
  collection: QuestCollection,
  questId: string,
  objectiveIndex: number,
  nextIdInput: string
): QuestCollection {
  const quest = collection.zh.find((entry) => entry.id === questId)
  if (!quest) return collection
  const nextId = nextIdInput.trim()
  if (!nextId) throw new Error('Objective ID cannot be empty.')
  if (
    quest.objectives.some(
      (objective, index) => index !== objectiveIndex && objective.id === nextId
    )
  ) {
    throw new Error(`Objective ID "${nextId}" already exists in this quest.`)
  }
  return updateObjectivePair(collection, questId, objectiveIndex, {
    shared: { id: nextId },
  })
}

export function deleteObjectivePair(
  collection: QuestCollection,
  questId: string,
  objectiveIndex: number
): QuestCollection {
  const remove = (quest: QuestRecord): QuestRecord => ({
    ...quest,
    objectives: quest.objectives.filter((_, index) => index !== objectiveIndex),
  })
  return {
    zh: collection.zh.map((quest) =>
      quest.id === questId ? remove(quest) : quest
    ),
    en: collection.en.map((quest) =>
      quest.id === questId ? remove(quest) : quest
    ),
  }
}

export function addRewardPair(
  collection: QuestCollection,
  questId: string
): QuestCollection {
  const reward: QuestReward = { type: 'exp', amount: 1 }
  const add = (quest: QuestRecord): QuestRecord => ({
    ...quest,
    rewards: [...quest.rewards, { ...reward }],
  })
  return {
    zh: collection.zh.map((quest) =>
      quest.id === questId ? add(quest) : quest
    ),
    en: collection.en.map((quest) =>
      quest.id === questId ? add(quest) : quest
    ),
  }
}

export function updateRewardPair(
  collection: QuestCollection,
  questId: string,
  rewardIndex: number,
  patch: Partial<{ type: string; id: string | undefined; amount: number }>
): QuestCollection {
  const update = (quest: QuestRecord): QuestRecord => ({
    ...quest,
    rewards: quest.rewards.map((reward, index) => {
      if (index !== rewardIndex) return reward
      const next = { ...reward }
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined) delete next[key]
        else next[key] = value
      }
      return next
    }),
  })
  return {
    zh: collection.zh.map((quest) =>
      quest.id === questId ? update(quest) : quest
    ),
    en: collection.en.map((quest) =>
      quest.id === questId ? update(quest) : quest
    ),
  }
}

export function deleteRewardPair(
  collection: QuestCollection,
  questId: string,
  rewardIndex: number
): QuestCollection {
  const remove = (quest: QuestRecord): QuestRecord => ({
    ...quest,
    rewards: quest.rewards.filter((_, index) => index !== rewardIndex),
  })
  return {
    zh: collection.zh.map((quest) =>
      quest.id === questId ? remove(quest) : quest
    ),
    en: collection.en.map((quest) =>
      quest.id === questId ? remove(quest) : quest
    ),
  }
}

export function addCompletionConditionPair(
  collection: QuestCollection,
  questId: string
): QuestCollection {
  const condition: CompletionConditionRecord = {
    type: 'flag_set',
    target: '',
  }
  const add = (quest: QuestRecord): QuestRecord => ({
    ...quest,
    completionConditions: [
      ...(quest.completionConditions ?? []),
      { ...condition },
    ],
  })
  return {
    zh: collection.zh.map((quest) =>
      quest.id === questId ? add(quest) : quest
    ),
    en: collection.en.map((quest) =>
      quest.id === questId ? add(quest) : quest
    ),
  }
}

export function updateCompletionConditionPair(
  collection: QuestCollection,
  questId: string,
  conditionIndex: number,
  patch: CompletionConditionPatch
): QuestCollection {
  const update = (quest: QuestRecord): QuestRecord => ({
    ...quest,
    completionConditions: (quest.completionConditions ?? []).map(
      (condition, index) => {
        if (index !== conditionIndex) return condition
        const next = { ...condition }
        for (const [key, value] of Object.entries(patch)) {
          if (value === undefined) delete next[key]
          else next[key] = value
        }
        return next
      }
    ),
  })
  return {
    zh: collection.zh.map((quest) =>
      quest.id === questId ? update(quest) : quest
    ),
    en: collection.en.map((quest) =>
      quest.id === questId ? update(quest) : quest
    ),
  }
}

export function deleteCompletionConditionPair(
  collection: QuestCollection,
  questId: string,
  conditionIndex: number
): QuestCollection {
  const remove = (quest: QuestRecord): QuestRecord => {
    const next: QuestRecord = { ...quest }
    const conditions = (quest.completionConditions ?? []).filter(
      (_, index) => index !== conditionIndex
    )
    if (conditions.length > 0) next.completionConditions = conditions
    else delete next.completionConditions
    return next
  }
  return {
    zh: collection.zh.map((quest) =>
      quest.id === questId ? remove(quest) : quest
    ),
    en: collection.en.map((quest) =>
      quest.id === questId ? remove(quest) : quest
    ),
  }
}
