import type { JsonObject } from './types'

export const ABILITY_TYPES = ['active', 'passive', 'ultimate'] as const
export const ABILITY_ELEMENTS = [
  'fire',
  'water',
  'wind',
  'earth',
  'light',
  'dark',
  'neutral',
] as const
export const ACTION_TARGETS = [
  'self',
  'enemy_single',
  'enemy_all',
  'none',
] as const
export const ACTION_CONDITION_TYPES = [
  'in_battle',
  'in_field',
  'stat_compare',
  'flag_required',
  'target_required',
  'target_alive',
  'cooldown_ready',
  'resource_enough',
] as const
export const ACTION_EFFECT_TYPES = [
  'damage',
  'heal',
  'resource_delta',
  'set_flag',
] as const
export const ACTION_RESOURCES = ['hp', 'mp', 'sp'] as const
export const ACTION_STATS = [
  'hp',
  'maxHp',
  'mp',
  'maxMp',
  'sp',
  'maxSp',
  'level',
] as const
export const ACTION_OPERATORS = ['>=', '<=', '==', '>'] as const
export const DAMAGE_TYPES = ['physical', 'magical'] as const
export const ACTION_RANGES = {
  damage: { min: 1, max: 9_999 },
  heal: { min: 1, max: 9_999 },
  cooldownTurns: { min: 0, max: 99 },
} as const

export type ActionConditionRecord = JsonObject & { type: string }
export type ActionEffectRecord = JsonObject & { type: string }
export type ActionRuleRecord = JsonObject & {
  target: string
  conditions: ActionConditionRecord[]
  effects: ActionEffectRecord[]
}
export type AbilityRecord = JsonObject & {
  id: string
  name: string
  description: string
  icon: string
  type: string
  element: string
  playerLearnable: boolean
  action?: ActionRuleRecord
}
export type AbilityCollection = { zh: AbilityRecord[]; en: AbilityRecord[] }
export type AbilitySharedPatch = Partial<{
  icon: string
  type: string
  element: string
  playerLearnable: boolean
  learnLevel: number | undefined
  maxLevel: number | undefined
  action: ActionRuleRecord | undefined
}>
export type AbilityLocalizedPatch = Partial<{
  name: string
  description: string
}>
type ParsedAbilityCollection =
  | { collection: AbilityCollection; error: null }
  | { collection: null; error: string }

function isObject(value: unknown): value is JsonObject {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function parseActionRule(
  value: unknown,
  path: string
): ActionRuleRecord | undefined {
  if (value === undefined) return undefined
  if (
    !isObject(value) ||
    typeof value.target !== 'string' ||
    !Array.isArray(value.conditions) ||
    !Array.isArray(value.effects)
  ) {
    throw new Error(`${path} needs target, conditions, and effects.`)
  }
  const conditions = value.conditions.map((entry, index) => {
    if (!isObject(entry) || typeof entry.type !== 'string') {
      throw new Error(`${path}.conditions[${index}] needs a type.`)
    }
    return { ...entry, type: entry.type }
  })
  const effects = value.effects.map((entry, index) => {
    if (!isObject(entry) || typeof entry.type !== 'string') {
      throw new Error(`${path}.effects[${index}] needs a type.`)
    }
    return { ...entry, type: entry.type }
  })
  return { ...value, target: value.target, conditions, effects }
}

function parseLocale(
  text: string,
  locale: 'Chinese' | 'English'
): AbilityRecord[] {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    throw new Error(
      `${locale} grimoire JSON is invalid: ${error instanceof Error ? error.message : 'Invalid JSON'}`
    )
  }
  if (!Array.isArray(value)) {
    throw new Error(`${locale} grimoire must be a JSON array.`)
  }
  const ids = new Set<string>()
  return value.map((entry, index) => {
    if (
      !isObject(entry) ||
      typeof entry.id !== 'string' ||
      !entry.id.trim() ||
      typeof entry.name !== 'string' ||
      typeof entry.description !== 'string' ||
      typeof entry.icon !== 'string' ||
      typeof entry.type !== 'string' ||
      typeof entry.element !== 'string' ||
      typeof entry.playerLearnable !== 'boolean'
    ) {
      throw new Error(
        `${locale} ability ${index + 1} is missing required Engine fields.`
      )
    }
    const id = entry.id.trim()
    if (ids.has(id)) {
      throw new Error(`${locale} grimoire contains duplicate id "${id}".`)
    }
    ids.add(id)
    const ability: AbilityRecord = {
      ...entry,
      id,
      name: entry.name,
      description: entry.description,
      icon: entry.icon,
      type: entry.type,
      element: entry.element,
      playerLearnable: entry.playerLearnable,
    }
    const action = parseActionRule(
      entry.action,
      `${locale} ability ${index + 1}.action`
    )
    if (action) ability.action = action
    return ability
  })
}

export function parseAbilityCollection(
  zhText: string,
  enText: string
): ParsedAbilityCollection {
  try {
    const zh = parseLocale(zhText, 'Chinese')
    const en = parseLocale(enText, 'English')
    if (
      zh.length !== en.length ||
      zh.some((ability, index) => ability.id !== en[index].id)
    ) {
      return {
        collection: null,
        error:
          'The Chinese and English grimoire must have the same IDs in the same order. Fix them in JSON mode.',
      }
    }
    return { collection: { zh, en }, error: null }
  } catch (error) {
    return {
      collection: null,
      error:
        error instanceof Error ? error.message : 'Grimoire JSON is invalid.',
    }
  }
}

export function normalizeAbilityInteger(
  input: string,
  range: { min: number; max: number }
): number {
  const value = Number(input)
  if (!Number.isFinite(value)) return range.min
  return Math.min(range.max, Math.max(range.min, Math.trunc(value)))
}

export function emptyActionRule(): ActionRuleRecord {
  return { target: 'enemy_single', conditions: [], effects: [] }
}

export function newCondition(type = 'in_battle'): ActionConditionRecord {
  if (type === 'stat_compare') {
    return { type, stat: 'hp', operator: '>=', value: 1 }
  }
  if (type === 'flag_required') return { type, flag: '', expected: true }
  if (type === 'resource_enough') {
    return { type, resource: 'mp', amount: 0 }
  }
  return { type }
}

export function newEffect(type = 'damage'): ActionEffectRecord {
  if (type === 'heal') return { type, amount: 1, resource: 'hp' }
  if (type === 'resource_delta') return { type, resource: 'mp', amount: 0 }
  if (type === 'set_flag') return { type, flag: '', value: true }
  return {
    type: 'damage',
    amount: 1,
    damageType: 'physical',
    includeAttackScaling: false,
  }
}

function nextId(collection: AbilityCollection): string {
  const ids = new Set(collection.zh.map((ability) => ability.id))
  if (!ids.has('new-ability')) return 'new-ability'
  let suffix = 2
  while (ids.has(`new-ability-${suffix}`)) suffix += 1
  return `new-ability-${suffix}`
}

function emptyAbility(id: string): AbilityRecord {
  return {
    id,
    name: '',
    description: '',
    icon: '✨',
    type: 'active',
    element: 'neutral',
    playerLearnable: false,
    action: emptyActionRule(),
  }
}

export function addAbilityPair(collection: AbilityCollection) {
  const id = nextId(collection)
  return {
    id,
    collection: {
      zh: [...collection.zh, emptyAbility(id)],
      en: [...collection.en, emptyAbility(id)],
    },
  }
}

function patchRecord(
  ability: AbilityRecord,
  patch: AbilitySharedPatch | AbilityLocalizedPatch
): AbilityRecord {
  const next = { ...ability }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete next[key]
    else next[key] = value
  }
  return next
}

export function updateAbilityPair(
  collection: AbilityCollection,
  id: string,
  patches: {
    shared?: AbilitySharedPatch
    zh?: AbilityLocalizedPatch
    en?: AbilityLocalizedPatch
  }
): AbilityCollection {
  return {
    zh: collection.zh.map((ability) =>
      ability.id === id
        ? patchRecord(
            patchRecord(ability, patches.shared ?? {}),
            patches.zh ?? {}
          )
        : ability
    ),
    en: collection.en.map((ability) =>
      ability.id === id
        ? patchRecord(
            patchRecord(ability, patches.shared ?? {}),
            patches.en ?? {}
          )
        : ability
    ),
  }
}

export function renameAbilityPair(
  collection: AbilityCollection,
  currentId: string,
  input: string
): AbilityCollection {
  const id = input.trim()
  if (!id) throw new Error('Ability ID cannot be empty.')
  if (id !== currentId && collection.zh.some((ability) => ability.id === id)) {
    throw new Error(`Ability ID "${id}" already exists.`)
  }
  return {
    zh: collection.zh.map((ability) =>
      ability.id === currentId ? { ...ability, id } : ability
    ),
    en: collection.en.map((ability) =>
      ability.id === currentId ? { ...ability, id } : ability
    ),
  }
}

export function deleteAbilityPair(
  collection: AbilityCollection,
  id: string
): AbilityCollection {
  return {
    zh: collection.zh.filter((ability) => ability.id !== id),
    en: collection.en.filter((ability) => ability.id !== id),
  }
}
