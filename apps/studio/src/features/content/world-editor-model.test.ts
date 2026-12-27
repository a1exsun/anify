import { expect, test } from 'vitest'
import {
  editPrologue,
  effectsIssue,
  parseEffects,
  parseWorldPair,
  publicationNotice,
  setPrologueEnabled,
  updateWorldPair,
  type WorldPair,
} from './world-editor-model'

const base = {
  id: 'anthromyth',
  name: '山海志异',
  description: '世界描述',
  version: '1.0.0',
  type: 'campaign',
  available: true,
}
/** Reads the text of both languages, as after a save. */
function read({ zh, en }: { zh: object; en: object }): WorldPair {
  const parsed = parseWorldPair(JSON.stringify(zh), JSON.stringify(en))
  if (!parsed.pair) throw new Error(parsed.error)
  return parsed.pair
}

test('promises listing and entry only for available worlds, never privacy', () => {
  const on = publicationNotice(true, 3)
  const off = publicationNotice(false, 3)
  expect(on).toContain('will see this world in the adventure list')
  expect(off).toContain('will not see this world in the adventure list')
  expect(off).toContain('cannot enter it')
  expect(off).toContain('does not make it private or undo publication')
  for (const notice of [on, off]) {
    expect(notice).toContain('revision 3 becomes public')
    expect(notice).toContain('cannot be deleted')
  }
})

test('keeps shared fields aligned, the party in order and names separate', () => {
  const shared = { version: '1.1.0', initialPartyCharacterIds: ['b', 'a'] }
  const updated = updateWorldPair(read({ zh: base, en: base }), {
    shared,
    en: { name: 'Anthromyth' },
  })
  expect(read(updated)).toEqual({
    zh: { ...base, ...shared },
    en: { ...base, ...shared, name: 'Anthromyth' },
  })
})

test('edits the prologue in one language or in both', () => {
  let pair = setPrologueEnabled(read({ zh: base, en: base }), true)
  pair = editPrologue(pair, (prologue) => {
    prologue.originAreaId = 'chaos-space'
    prologue.steps.splice(-1, 0, { story: '', effects: { gold: 5 } })
  })
  pair = editPrologue(
    pair,
    (prologue) => {
      prologue.opening.narrative = '密档阁深夜。'
      prologue.steps[0].hint = '打开背包'
    },
    'zh'
  )
  const written = {
    originAreaId: 'chaos-space',
    areaId: '',
    guide: '',
    opening: { narrative: '', choices: ['', '', ''] },
    steps: [
      { story: '', effects: { gold: 5 } },
      { story: '', effects: { end: true } },
    ],
  }
  expect(read(pair).en.prologue).toEqual(written)
  expect(read(pair).zh.prologue).toEqual({
    ...written,
    opening: { ...written.opening, narrative: '密档阁深夜。' },
    steps: [{ ...written.steps[0], hint: '打开背包' }, written.steps[1]],
  })
  expect(setPrologueEnabled(pair, false)).toEqual({ zh: base, en: base })
})

test('rejects a prologue that the form cannot show, but keeps what can be corrected in it', () => {
  const { prologue } = setPrologueEnabled({ zh: base, en: base }, true).zh
  const world = (patch: object) => ({
    ...base,
    prologue: { ...(prologue as object), ...patch },
  })
  const steps = [{ story: '', effects: '{ "gold": ' }]
  const pictures = [{ image: 'typed-so-far', text: '' }]
  const unfinished = world({ steps, pictures })
  expect(read({ zh: unfinished, en: unfinished }).zh).toEqual(unfinished)
  expect(() =>
    read({
      zh: world({ opening: { narrative: 'x', choices: 'one' } }),
      en: base,
    })
  ).toThrow('prologue.opening.choices')
  expect(() => read({ zh: world({ steps: [] }), en: base })).toThrow('steps')
  expect(() => read({ zh: world({ pictures }), en: world({}) })).toThrow(
    'same number of steps and pictures'
  )
  expect(() => read({ zh: world({}), en: base })).toThrow(
    'same number of steps'
  )
})

test('keeps the text of unfinished effects and says what is wrong with them', () => {
  expect(parseEffects(' ')).toBeUndefined()
  expect(parseEffects('{ "gold": 5 }')).toEqual({ gold: 5 })
  for (const text of ['{ "gold": ', '5', '[]']) {
    expect(parseEffects(text)).toBe(text)
    expect(effectsIssue(text)).toMatch(/not a JSON object/)
  }
  expect(effectsIssue(undefined)).toBeNull()
  expect(effectsIssue({ gold: 5, end: true })).toBeNull()
  expect(effectsIssue({ gold: 0 })).toMatch(/^gold /)
  expect(effectsIssue({ showcase: 'video' })).toMatch(/showcase/)
})
