import type { Adventure } from './adventure.ts'
import { d20, type Save } from './rules.ts'

export type SaveResult = { ok: true; save: Save } | { ok: false; reason: 'damaged' | 'other-version' }

/** Accepts only a save this adventure could have written. It finds damage, not cheating. */
export function parseSave(adventure: Adventure, text: string): SaveResult {
  const damaged = { ok: false, reason: 'damaged' } as const
  let raw: Partial<Save> | null
  try {
    raw = JSON.parse(text)
  } catch {
    return damaged
  }
  if (typeof raw !== 'object' || raw === null || !Number.isInteger(raw.format) || typeof raw.adventure !== 'string' || !Number.isInteger(raw.revision)) return damaged
  if (raw.format !== 1 || raw.adventure !== adventure.id || raw.revision !== adventure.revision) return { ok: false, reason: 'other-version' }

  const { seed, rolls, turn, scene, quest, items, equipped, taken, roll } = raw
  const count = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0
  const uniqueTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every((entry) => typeof entry === 'string') && new Set(value).size === value.length
  const choices = new Map(adventure.scenes.flatMap(({ id, choices }) => choices.map((choice) => [`${id}/${choice.id}`, choice])))
  const itemOf = (id: string) => adventure.items.find((item) => item.id === id)

  if (!count(seed) || seed > 0xffff_ffff || !count(rolls) || !count(turn) || rolls > turn) return damaged
  if (!adventure.scenes.some(({ id }) => id === scene)) return damaged
  if (quest !== 'open' && quest !== 'active' && quest !== 'complete' && quest !== 'rewarded') return damaged
  if (!Array.isArray(items) || !items.every((entry) => entry && itemOf(entry.item) && count(entry.count) && entry.count > 0)) return damaged
  if (!uniqueTexts(items.map((entry) => entry.item))) return damaged
  if (!uniqueTexts(equipped) || !uniqueTexts(taken) || !taken.every((id) => choices.get(id)?.gain)) return damaged
  if (!equipped.every((id) => items.some((entry) => entry.item === id))) return damaged
  const slots = equipped.map((id) => itemOf(id)?.slot)
  if (slots.includes(undefined) || !uniqueTexts(slots)) return damaged
  if (roll !== null) {
    const check = roll && choices.get(roll.choice)?.check
    if (!check || rolls === 0 || roll.die !== d20(seed, rolls - 1) || !count(roll.bonus) || roll.difficulty !== check.difficulty
      || roll.success !== (roll.die + roll.bonus >= roll.difficulty)) return damaged
  }
  return { ok: true, save: { format: 1, adventure: adventure.id, revision: adventure.revision, seed, rolls, turn, scene: scene!, quest, items, equipped, taken, roll } }
}
