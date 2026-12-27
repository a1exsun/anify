import assert from 'node:assert/strict'
import test from 'node:test'
import type { JsonObject, WorldSource } from '../src/check.ts'
import { completeReferenceFixture, draft, publish, worldSource } from './fixtures.ts'

const texts = {
  zh: { narrative: '圣枢院的密档阁在夜里只剩下烛火。', choices: ['调阅深层档案架', '独自越过铁栅', '先誊抄时间戳'] },
  en: { narrative: 'Only candlelight remains in the sealed archive.', choices: ['Request the deep stacks', 'Slip past the grille', 'Copy the timestamps'] },
}
type Start = 'campaignZero' | 'prologue'

function startSource(key: Start): WorldSource {
  const source = worldSource(({ metadata }) => {
    metadata.areas = [
      { id: 'chaos-space', type: 'town', connectedAreas: ['sancuria'] },
      { id: 'sancuria', type: 'adventure', connectedAreas: ['chaos-space', 'plaza'] },
      { id: 'plaza', type: 'town', connectedAreas: [] },
    ]
    metadata.enemies = [{ id: 'corrupted-forest-wolf' }]
  })
  for (const locale of ['zh', 'en'] as const) {
    const said = (text: string) => `${locale} ${text}`
    ;(source.locales[locale].metadata.world as JsonObject)[key] = {
      originAreaId: 'chaos-space', areaId: 'sancuria', opening: structuredClone(texts[locale]),
      ...(key === 'prologue' && {
        pictures: [{ image: '/worlds/gate.webp', text: said('gate') }],
        guide: said('guide'),
        steps: [
          { story: said('letter'), hint: said('open the bag'), effects: { items: [{ itemId: 'sealed-letter', quantity: 1, name: said('Letter'), description: said('Letter') }], gold: 5, picture: '/worlds/letter.webp' } },
          { story: said('quest'), effects: {
            quest: { id: 'read-letter', name: said('Read'), description: said('Read'), category: 'main', objectives: [{ id: 'read', description: said('Read') }], rewards: [{ type: 'gold', amount: 5 }], completionConditions: [{ type: 'item_acquired', target: 'sealed-letter' }] },
            memory: { kind: 'video', asset: '/worlds/letter.mp4' }, flags: ['letter-read'],
          } },
          { story: said('wolf'), effects: { battle: { enemyId: 'corrupted-forest-wolf' } } },
          { story: said('home'), effects: { end: true } },
        ],
      }),
    }
  }
  return completeReferenceFixture(source)
}

type Prologue = JsonObject & { opening: { narrative: string; choices: string[] }; steps: { story: string; hint?: string; effects?: JsonObject }[] }
const startOf = (metadata: JsonObject, key: Start = 'prologue') => (metadata.world as JsonObject)[key] as Prologue
const area = (metadata: JsonObject, id: string) => (metadata.areas as JsonObject[]).find((entry) => entry.id === id)!

function edit(mutate: (zh: JsonObject, en: JsonObject) => void, key: Start = 'prologue'): WorldSource {
  const source = startSource(key)
  mutate(source.locales.zh.metadata, source.locales.en.metadata)
  return source
}
const both = (mutate: (metadata: JsonObject) => void, key?: Start) => edit((zh, en) => { mutate(zh); mutate(en) }, key)

for (const key of ['campaignZero', 'prologue'] as const) {
  test(`${key}: publishes a localized opening with a dedicated origin town`, () => {
    assert.equal(publish(startSource(key)), '')
  })

  test(`${key}: requires both languages for the opening and exactly three choices`, () => {
    assert.match(publish(edit((zh) => { startOf(zh, key).opening.narrative = '' }, key)), new RegExp(`${key}\\.opening\\.narrative requires both Chinese and English`))
    assert.match(publish(edit((_, en) => { startOf(en, key).opening.choices[1] = ' ' }, key)), /choices\[1\] requires both Chinese and English/)
    assert.match(draft(both((metadata) => { startOf(metadata, key).opening.choices.pop() }, key)), /choices/)
  })

  test(`${key}: keeps the origin and area identical across locales`, () => {
    assert.match(draft(edit((_, en) => { startOf(en, key).areaId = 'plaza' }, key)), /areaId must be the same in both languages/)
  })

  test(`${key}: rejects worlds that would leak players out of it or stop them in it`, () => {
    const cases: [(metadata: JsonObject) => void, RegExp][] = [
      [(metadata) => { (area(metadata, 'chaos-space').connectedAreas as string[]).push('plaza') }, /origin town must connect only to the adventure area/],
      [(metadata) => { area(metadata, 'chaos-space').shopItemIds = ['potion']; metadata.items = [{ id: 'potion', name: 'Potion', description: 'Potion', type: 'consumable', rarity: 'common', icon: '', stackable: true, maxStack: 10, price: 1 }] }, /must not sell items/],
      [(metadata) => { area(metadata, 'chaos-space').unlocked = false }, /originAreaId must reference an unlocked town/],
      [(metadata) => { area(metadata, 'chaos-space').type = 'adventure' }, /originAreaId must reference an unlocked town/],
      [(metadata) => { area(metadata, 'sancuria').connectedAreas = ['plaza'] }, /in both directions/],
      [(metadata) => { area(metadata, 'sancuria').unlocked = false }, /areaId must reference an unlocked adventure area/],
      [(metadata) => { area(metadata, 'plaza').type = 'adventure' }, /exactly one other unlocked town/],
      [(metadata) => { area(metadata, 'sancuria').type = 'town' }, /areaId must reference an unlocked adventure area/],
      [(metadata) => { area(metadata, 'plaza').unlocked = false }, /exactly one other unlocked town/],
      [(metadata) => { startOf(metadata, key).areaId = 'missing' }, new RegExp(`${key}\\.areaId references unknown ID missing`)],
      // Without the enemy of its battle no player could go on.
      [(metadata) => { metadata.enemies = [] }, /corrupted-forest-wolf/],
    ]
    for (const [mutate, error] of cases) assert.match(publish(both(mutate, key)), error)
  })

  test(`${key}: lets drafts keep missing references until publication`, () => {
    const source = both((metadata) => { startOf(metadata, key).areaId = 'not-authored-yet' }, key)
    assert.equal(draft(source), '')
    assert.match(publish(source), /references unknown ID not-authored-yet/)
    const empty = both((metadata) => { startOf(metadata, key).areaId = '' }, key)
    assert.equal(draft(empty), '')
    assert.match(publish(empty), /areaId requires a reference ID/)
  })
}

test('refuses steps that Engine could not carry out', () => {
  const step = (index: number, effects: JsonObject | undefined) => (metadata: JsonObject) => { startOf(metadata).steps[index]!.effects = effects }
  const cases: [(metadata: JsonObject) => void, RegExp][] = [
    [(metadata) => { startOf(metadata).steps = [] }, /prologue\.steps: /],
    [step(3, undefined), /steps\[3\]\.effects\.end is required in the last step/],
    [step(1, { end: true }), /steps\[1\]\.effects\.end belongs only in the last step/],
    [step(3, { end: true, battle: { enemyId: 'corrupted-forest-wolf' } }), /steps\[3\]\.effects\.battle must be the only effect/],
    [step(2, { gold: 1, battle: { enemyId: 'corrupted-forest-wolf' } }), /steps\[2\]\.effects\.battle must be the only effect/],
    [step(2, { battle: { enemyId: 'nobody' } }), /battle\.enemyId references unknown ID nobody/],
    [step(0, undefined), /quest\.completionConditions\[0\]\.target references unknown ID sealed-letter/],
    [step(0, { gold: 0 }), /effects\.gold: /],
    [step(0, { showcase: 'video' }), /effects\.showcase is not part of the world format/],
    [step(0, { picture: 'letter.webp' }), /effects\.picture: /],
  ]
  for (const [mutate, error] of cases) assert.match(publish(both(mutate)), error)
})

test('needs the text of every step in both languages, and the same effects', () => {
  assert.match(publish(edit((zh) => { startOf(zh).steps[0]!.story = ' ' })), /steps\[0\]\.story requires both Chinese and English/)
  assert.match(publish(edit((_, en) => { delete startOf(en).steps[0]!.hint })), /steps\[0\]\.hint requires both Chinese and English/)
  assert.match(publish(edit((_, en) => { startOf(en).guide = '' })), /prologue\.guide requires both Chinese and English/)
  assert.match(publish(edit((_, en) => { ((startOf(en).pictures as JsonObject[])[0]!).text = '' })), /pictures\[0\]\.text requires both Chinese and English/)
  assert.match(draft(edit((_, en) => { startOf(en).steps[0]!.effects!.gold = 6 })), /steps\[0\]\.effects\.gold must be the same in both languages/)
})
