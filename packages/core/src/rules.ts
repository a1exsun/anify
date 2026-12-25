import type { Adventure, Choice, Effects, Grant } from './adventure.ts'

export type Roll = { choice: string; die: number; bonus: number; difficulty: number; success: boolean }
export type Save = {
  format: 1
  adventure: string
  revision: number
  seed: number
  rolls: number
  /** Counts accepted actions. An action made for another turn is refused, so a repeat changes nothing. */
  turn: number
  scene: string
  quest: 'open' | 'active' | 'complete' | 'rewarded'
  items: Grant[]
  equipped: string[]
  /** Choices whose items were already given, as "scene/choice". */
  taken: string[]
  roll: Roll | null
}
export type Action = { turn: number } & (
  | { type: 'choose'; choice: string }
  | { type: 'equip' | 'unequip'; item: string }
  | { type: 'claim' }
)

/** The same seed and index always give the same die, so reloading cannot change a result. The mixer is mulberry32. */
export function d20(seed: number, index: number): number {
  let value = (seed + Math.imul(index + 1, 0x6d2b79f5)) | 0
  value = Math.imul(value ^ (value >>> 15), value | 1)
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
  return Math.floor(((value ^ (value >>> 14)) >>> 0) / 0x1_0000_0000 * 20) + 1
}

export function startAdventure(adventure: Adventure, seed: number): Save {
  return {
    format: 1, adventure: adventure.id, revision: adventure.revision, seed: seed >>> 0, rolls: 0, turn: 0,
    scene: adventure.start, quest: 'open', items: [], equipped: [], taken: [], roll: null,
  }
}

const countOf = (save: Save, item: string) => save.items.find((entry) => entry.item === item)?.count ?? 0

export function availableChoices(adventure: Adventure, save: Save): Choice[] {
  const scene = adventure.scenes.find(({ id }) => id === save.scene)
  return (scene?.choices ?? []).filter((choice) =>
    (choice.quest !== 'accept' || save.quest === 'open')
    && (choice.quest !== 'complete' || save.quest === 'active')
    && (choice.spend ?? []).every(({ item, count }) => countOf(save, item) >= count)
    && !save.taken.includes(`${save.scene}/${choice.id}`))
}

// shortcut: no bag limit, a sample can only give each item once per choice. Add one when loot can repeat.
function applyEffects(save: Save, { quest, gain = [], spend = [] }: Effects): Save {
  const counts = new Map(save.items.map(({ item, count }) => [item, count]))
  for (const { item, count } of gain) counts.set(item, (counts.get(item) ?? 0) + count)
  for (const { item, count } of spend) counts.set(item, (counts.get(item) ?? 0) - count)
  const items = [...counts].filter(([, count]) => count > 0).map(([item, count]) => ({ item, count }))
  return {
    ...save,
    items,
    equipped: save.equipped.filter((item) => counts.get(item)! > 0),
    quest: quest === 'accept' ? 'active' : quest === 'complete' ? 'complete' : save.quest,
  }
}

/** Returns the next save, or the same object when the action is stale or not allowed. */
export function act(adventure: Adventure, save: Save, action: Action): Save {
  if (action.turn !== save.turn) return save
  const next = { ...save, turn: save.turn + 1 }
  const itemOf = (id: string) => adventure.items.find((item) => item.id === id)

  switch (action.type) {
    case 'claim':
      return save.quest === 'complete' ? { ...applyEffects(next, { gain: adventure.quest.reward }), quest: 'rewarded' } : save
    case 'equip': {
      const slot = itemOf(action.item)?.slot
      if (!slot || countOf(save, action.item) === 0 || save.equipped.includes(action.item)) return save
      return { ...next, equipped: [...save.equipped.filter((id) => itemOf(id)?.slot !== slot), action.item] }
    }
    case 'unequip':
      return save.equipped.includes(action.item) ? { ...next, equipped: save.equipped.filter((id) => id !== action.item) } : save
    case 'choose': {
      const choice = availableChoices(adventure, save).find(({ id }) => id === action.choice)
      if (!choice) return save
      let roll: Roll | null = null
      if (choice.check) {
        const die = d20(save.seed, save.rolls)
        const bonus = save.equipped.reduce((sum, id) => sum + (itemOf(id)?.bonus ?? 0), 0)
        const { difficulty, failure } = choice.check
        roll = { choice: `${save.scene}/${choice.id}`, die, bonus, difficulty, success: die + bonus >= difficulty }
        next.rolls += 1
        if (!roll.success) return { ...next, roll, scene: failure }
      }
      return {
        ...applyEffects(next, choice),
        roll,
        scene: choice.to,
        taken: choice.gain ? [...save.taken, `${save.scene}/${choice.id}`] : save.taken,
      }
    }
  }
}
