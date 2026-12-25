import assert from 'node:assert/strict'
import test from 'node:test'
import { parseAdventure, startAdventure } from '@anify-open/core'
import source from '@anify-open/starter' with { type: 'json' }
import { backUp, load, saveKey, store } from './store.ts'

const adventure = parseAdventure(source)
const key = saveKey(adventure)

function memory(entries: Record<string, string> = {}, full = false) {
  const data = new Map(Object.entries(entries))
  return {
    data,
    getItem: (name: string) => data.get(name) ?? null,
    setItem: (name: string, value: string) => {
      if (full) throw new Error('QuotaExceededError')
      data.set(name, value)
    },
  }
}

test('stores and loads a save', () => {
  const storage = memory()
  const save = startAdventure(adventure, 3)
  assert.deepEqual(load(storage, adventure), { state: 'empty' })
  assert.ok(store(storage, adventure, save))
  assert.deepEqual(load(storage, adventure), { state: 'ready', save })
})

test('loading a damaged save leaves it untouched', () => {
  const storage = memory({ [key]: '{"half' })
  assert.deepEqual(load(storage, adventure), { state: 'blocked', reason: 'damaged' })
  assert.deepEqual([...storage.data], [[key, '{"half']])
})

test('backing up keeps every earlier backup and the save itself until a new one replaces it', () => {
  const storage = memory({ [key]: 'second', [`${key}:backup:1`]: 'first' })
  assert.ok(backUp(storage, adventure))
  assert.deepEqual([...storage.data], [[key, 'second'], [`${key}:backup:1`, 'first'], [`${key}:backup:2`, 'second']])
})

test('a full storage fails without losing anything', () => {
  const storage = memory({ [key]: 'broken' }, true)
  assert.equal(store(storage, adventure, startAdventure(adventure, 1)), false)
  assert.equal(backUp(storage, adventure), false)
  assert.deepEqual([...storage.data], [[key, 'broken']])
})
