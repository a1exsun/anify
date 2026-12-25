import assert from 'node:assert/strict'
import test from 'node:test'
import { act, availableChoices, d20, parseAdventure, parseSave, startAdventure, type Save } from './index.ts'

// The framework is tested with its own tiny adventure, never with a sample.
const source = {
  format: 1, id: 'tiny', revision: 2, title: 'Tiny',
  items: [
    { id: 'key', name: 'Key', description: 'Opens the door.' },
    { id: 'cap', name: 'Cap', description: 'Warm.', slot: 'head', bonus: 2 },
    { id: 'crown', name: 'Crown', description: 'Heavy.', slot: 'head', bonus: 5 },
    { id: 'coin', name: 'Coin', description: 'Shiny.' },
  ],
  quest: { title: 'Door', goal: 'Open it.', reward: [{ item: 'coin', count: 3 }] },
  start: 'hall',
  scenes: [
    { id: 'hall', title: 'Hall', text: 'A door.', choices: [
      { id: 'accept', label: 'Accept', to: 'hall', quest: 'accept', gain: [{ item: 'key', count: 1 }, { item: 'cap', count: 1 }, { item: 'crown', count: 1 }] },
      { id: 'jump', label: 'Jump', to: 'hall', check: { difficulty: 11, failure: 'floor' } },
      { id: 'open', label: 'Open', to: 'end', quest: 'complete', spend: [{ item: 'key', count: 1 }] },
    ] },
    { id: 'floor', title: 'Floor', text: 'Ouch.', choices: [{ id: 'up', label: 'Up', to: 'hall' }] },
    { id: 'end', title: 'End', text: 'Open.', choices: [] },
  ],
}
const tiny = parseAdventure(source)
const choose = (save: Save, choice: string) => act(tiny, save, { type: 'choose', choice, turn: save.turn })
const ids = (save: Save) => availableChoices(tiny, save).map(({ id }) => id)
const have = (save: Save, item: string) => save.items.find((entry) => entry.item === item)?.count ?? 0
const seedFor = (wanted: (die: number) => boolean) => { let seed = 0; while (!wanted(d20(seed, 0))) seed += 1; return seed }

test('the die is fixed by seed and index, and covers 1 to 20 evenly', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map((index) => d20(42, index)), [0, 1, 2, 3, 4].map((index) => d20(42, index)))
  const counts = new Map<number, number>()
  for (let index = 0; index < 20_000; index += 1) counts.set(d20(7, index), (counts.get(d20(7, index)) ?? 0) + 1)
  assert.deepEqual([...counts.keys()].sort((a, b) => a - b), Array.from({ length: 20 }, (_, index) => index + 1))
  for (const count of counts.values()) assert.ok(count > 850 && count < 1150, String(count))
})

test('a check compares die plus bonus with the difficulty at the boundary', () => {
  const nine = startAdventure(tiny, seedFor((die) => die === 9))
  const bare = choose(nine, 'jump')
  assert.deepEqual([bare.scene, bare.roll], ['floor', { choice: 'hall/jump', die: 9, bonus: 0, difficulty: 11, success: false }])
  let ready = choose(nine, 'accept')
  ready = act(tiny, ready, { type: 'equip', item: 'cap', turn: ready.turn })
  const helped = choose(ready, 'jump')
  assert.deepEqual([helped.scene, helped.roll?.bonus, helped.roll?.success], ['hall', 2, true])
})

test('quest, gain and spend happen once and in order', () => {
  const start = startAdventure(tiny, 1)
  assert.deepEqual(ids(start), ['accept', 'jump'])
  assert.equal(choose(start, 'open'), start)
  const accepted = choose(start, 'accept')
  assert.deepEqual([accepted.quest, have(accepted, 'key'), ids(accepted)], ['active', 1, ['jump', 'open']])
  const opened = choose(accepted, 'open')
  assert.deepEqual([opened.quest, have(opened, 'key'), opened.scene, ids(opened)], ['complete', 0, 'end', []])
})

test('a repeated action or a second claim never pays twice', () => {
  const opened = choose(choose(startAdventure(tiny, 1), 'accept'), 'open')
  const claim = { type: 'claim', turn: opened.turn } as const
  const paid = act(tiny, opened, claim)
  assert.deepEqual([paid.quest, have(paid, 'coin')], ['rewarded', 3])
  assert.equal(act(tiny, paid, claim), paid)
  assert.equal(act(tiny, paid, { type: 'claim', turn: paid.turn }), paid)
  const early = startAdventure(tiny, 1)
  assert.equal(act(tiny, early, { type: 'claim', turn: 0 }), early)
})

test('an action made for another turn is refused even when it would be legal now', () => {
  const start = startAdventure(tiny, seedFor((die) => die >= 11))
  const jump = { type: 'choose', choice: 'jump', turn: 0 } as const
  const jumped = act(tiny, start, jump)
  assert.deepEqual([jumped.scene, jumped.rolls], ['hall', 1])
  assert.equal(act(tiny, jumped, jump), jumped)
  assert.equal(act(tiny, start, { ...jump, turn: 1 }), start)
})

test('one item per slot, and only owned equipment', () => {
  const start = startAdventure(tiny, 1)
  assert.equal(act(tiny, start, { type: 'equip', item: 'cap', turn: 0 }), start)
  let save = choose(start, 'accept')
  assert.equal(act(tiny, save, { type: 'equip', item: 'key', turn: save.turn }), save)
  for (const item of ['cap', 'crown']) save = act(tiny, save, { type: 'equip', item, turn: save.turn })
  assert.deepEqual(save.equipped, ['crown'])
  assert.deepEqual(act(tiny, save, { type: 'unequip', item: 'crown', turn: save.turn }).equipped, [])
})

test('actions never change the save they were given', () => {
  const accepted = choose(startAdventure(tiny, 1), 'accept')
  const before = JSON.stringify(accepted)
  choose(accepted, 'open')
  act(tiny, accepted, { type: 'equip', item: 'cap', turn: accepted.turn })
  assert.equal(JSON.stringify(accepted), before)
})

test('a save survives a round trip at every step', () => {
  let save = startAdventure(tiny, seedFor((die) => die < 11))
  for (const choice of ['accept', 'jump', 'up', 'open']) {
    assert.deepEqual(parseSave(tiny, JSON.stringify(save)), { ok: true, save })
    save = choose(save, choice)
  }
  save = act(tiny, save, { type: 'claim', turn: save.turn })
  assert.deepEqual(parseSave(tiny, JSON.stringify(save)), { ok: true, save })
})

test('damaged saves and saves of another version are told apart', () => {
  let good = choose(choose(startAdventure(tiny, seedFor((die) => die < 11)), 'accept'), 'jump')
  good = act(tiny, good, { type: 'equip', item: 'cap', turn: good.turn })
  const reason = (change: object) => { const result = parseSave(tiny, JSON.stringify({ ...good, ...change })); return result.ok ? 'ok' : result.reason }
  assert.equal(reason({}), 'ok')
  for (const change of [{ format: 2 }, { revision: 1 }, { adventure: 'other' }]) assert.equal(reason(change), 'other-version')
  for (const change of [
    { format: undefined }, { seed: -1 }, { seed: 2 ** 32 }, { seed: good.seed + 1000 }, { rolls: 99 }, { turn: 1.5 }, { scene: 'nowhere' }, { quest: 'won' },
    { items: null }, { items: [null] }, { items: [{ item: 'ghost', count: 1 }] }, { items: [{ item: 'cap', count: 0 }] }, { items: [{ item: 'cap', count: 1 }, { item: 'cap', count: 1 }] },
    { equipped: ['coin'] }, { equipped: ['cap', 'crown'] }, { equipped: ['key'] }, { taken: ['hall/jump'] }, { taken: 'x' }, { roll: undefined }, { roll: {} }, { roll: { ...good.roll, success: true } },
  ]) assert.equal(reason(change), 'damaged', JSON.stringify(change))
  for (const text of ['', '{', 'null', '[]', '1']) assert.deepEqual(parseSave(tiny, text), { ok: false, reason: 'damaged' })
})

test('illegal adventures are refused with the place of the problem', () => {
  const broken = (change: (copy: any) => void) => { const copy = structuredClone(source); change(copy); return () => parseAdventure(copy) }
  for (const [change, message] of [
    [(a) => { a.format = 2 }, /format: must be 1/],
    [(a) => { a.titel = 'x' }, /adventure\.titel: is not a known field/],
    [(a) => { a.title = ' ' }, /title: must be text/],
    [(a) => { a.items[0].id = 'Bad Id' }, /items\[0\]\.id/],
    [(a) => { a.items[1].id = 'key' }, /items: repeats "key"/],
    [(a) => { delete a.items[1].bonus }, /items\[1\]\.bonus/],
    [(a) => { a.quest.reward[0].item = 'ghost' }, /quest\.reward: names the unknown item "ghost"/],
    [(a) => { a.quest.reward[0].count = -5 }, /quest\.reward\[0\]\.count/],
    [(a) => { a.quest.reward = [] }, /quest\.reward: must not be empty/],
    [(a) => { a.scenes[0].choices[2].spend[0].item = 'ghost' }, /scenes\.hall\.open: names the unknown item/],
    [(a) => { a.scenes[1].choices[0].to = 'nowhere' }, /scenes\.floor\.up: leads to the unknown scene/],
    [(a) => { a.scenes[0].choices[1].check.difficulty = 1.5 }, /check\.difficulty/],
    [(a) => { a.scenes[0].choices[1].id = 'accept' }, /choices: repeats "accept"/],
    [(a) => { a.start = 'nowhere' }, /start: names the unknown scene/],
    [(a) => { delete a.scenes[0].choices[2].quest }, /quest: has no choice that can complete it/],
    [(a) => { a.scenes.push({ id: 'attic', title: 'A', text: 'A', choices: [] }) }, /scenes\.attic: cannot be reached/],
    [(a) => { a.scenes[1].choices[0].to = 'floor' }, /scenes\.floor: never leads to an ending/],
    [(a) => { a.scenes = 'x' }, /scenes: must be a list/],
  ] as [(copy: any) => void, RegExp][]) assert.throws(broken(change), message)
  for (const value of [null, [], 'x', 1]) assert.throws(() => parseAdventure(value), /adventure: must be an object/)
})

