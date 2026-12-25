import assert from 'node:assert/strict'
import test from 'node:test'
import { act, availableChoices, parseAdventure, startAdventure, type Save } from '../../packages/core/src/index.ts'
import source from './adventure.json' with { type: 'json' }

const adventure = parseAdventure(source)

test('no order of choices or dice can leave the player stuck', () => {
  const seen = new Set<string>()
  const endings = new Set<string>()
  const queue: Save[] = Array.from({ length: 40 }, (_, seed) => startAdventure(adventure, seed))
  for (let save = queue.pop(); save; save = queue.pop()) {
    const { turn, ...state } = save
    const key = JSON.stringify(state)
    if (seen.has(key)) continue
    seen.add(key)
    const options = availableChoices(adventure, save)
    if (options.length === 0) {
      assert.equal(save.quest, 'complete', `stuck in ${save.scene}`)
      endings.add(save.scene)
    }
    for (const { id } of options) queue.push(act(adventure, save, { type: 'choose', choice: id, turn }))
    if (save.items.some(({ item }) => item === 'boots') && !save.equipped.includes('boots')) queue.push(act(adventure, save, { type: 'equip', item: 'boots', turn }))
  }
  assert.deepEqual([...endings], ['lit'])
  for (const scene of adventure.scenes) assert.ok([...seen].some((key) => key.includes(`"scene":"${scene.id}"`)), scene.id)
})
