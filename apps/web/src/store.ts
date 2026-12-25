import { parseSave, type Adventure, type Save } from '@anify-open/core'

export type Loaded = { state: 'empty' } | { state: 'ready'; save: Save } | { state: 'blocked'; reason: 'damaged' | 'other-version' }
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>

export const saveKey = (adventure: Adventure) => `anify-open:${adventure.id}`

export function load(storage: Storage, adventure: Adventure): Loaded {
  const text = storage.getItem(saveKey(adventure))
  if (text === null) return { state: 'empty' }
  const result = parseSave(adventure, text)
  return result.ok ? { state: 'ready', save: result.save } : { state: 'blocked', reason: result.reason }
}

export function store(storage: Storage, adventure: Adventure, save: Save): boolean {
  try {
    storage.setItem(saveKey(adventure), JSON.stringify(save))
    return true
  } catch {
    return false
  }
}

/**
 * Copies an unreadable save to its own key. The original stays until the new save replaces it in one write, because
 * another tab could fill a gap in between.
 */
export function backUp(storage: Storage, adventure: Adventure): boolean {
  const key = saveKey(adventure)
  const text = storage.getItem(key)
  if (text === null) return true
  let number = 1
  while (storage.getItem(`${key}:backup:${number}`) !== null) number += 1
  const backup = `${key}:backup:${number}`
  try {
    storage.setItem(backup, text)
  } catch {
    return false
  }
  return storage.getItem(backup) === text
}
