import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import starter from '../samples/starter/adventure.json' with { type: 'json' }
import { checkSamples } from './samples.ts'

test('all checked-in adventure samples load independently', () => {
  assert.ok(checkSamples().some(({ id }) => id === starter.id))
})

test('new samples are discovered and cannot reuse a save identity or refer to a missing scene', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'anify-samples-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const put = (name: string, value: unknown) => {
    mkdirSync(join(root, name), { recursive: true })
    writeFileSync(join(root, name, 'adventure.json'), JSON.stringify(value))
  }
  put('one', starter)
  put('two', { ...starter, id: 'another' })
  assert.equal(checkSamples(root).length, 2)
  put('two', starter)
  assert.throws(() => checkSamples(root), /duplicate.*one.*two/)
  put('two', { ...starter, start: 'absent' })
  assert.throws(() => checkSamples(root), /two\/adventure.json:.*[\s\S]*unknown scene/)
})
