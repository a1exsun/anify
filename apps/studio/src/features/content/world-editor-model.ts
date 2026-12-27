import {
  prologue,
  prologueEffects,
  type Prologue,
} from '@anify/module-contract'
import { isJsonObject, parseStringArray } from './editor-values'
import type { JsonObject, JsonValue, StudioLocale } from './types'

export const WORLD_TYPES = ['campaign', 'sandbox'] as const
type WorldRecord = JsonObject & {
  id: string
  name: string
  description: string
  version: string
  type: string
  available: boolean
}

export type WorldPair = { zh: WorldRecord; en: WorldRecord }

type WorldSharedPatch = Partial<{
  id: string
  version: string
  type: string
  coverImage: string | undefined
  available: boolean
  defaultCharacter: string | undefined
  initialPartyCharacterIds: string[]
  createdAt: string | undefined
  updatedAt: string | undefined
}>

type WorldLocalizedPatch = Partial<{
  name: string
  description: string
}>

type ParsedWorldPair =
  | { pair: WorldPair; error: null }
  | { pair: null; error: string }

function stringValue(record: JsonObject, key: string, path: string): string {
  const value = record[key]
  if (typeof value !== 'string')
    throw new Error(`${path}.${key} must be a string.`)
  return value
}

function booleanValue(record: JsonObject, key: string, path: string): boolean {
  const value = record[key]
  if (typeof value !== 'boolean')
    throw new Error(`${path}.${key} must be a boolean.`)
  return value
}

function optionalString(record: JsonObject, key: string, path: string) {
  const value = record[key]
  if (value === undefined) return undefined
  if (typeof value !== 'string')
    throw new Error(`${path}.${key} must be a string.`)
  return value
}

/** Refuses what the form cannot show. Wrong pictures and effects are shown, so that they can be corrected. */
function checkPrologue(value: JsonValue, path: string) {
  const issue = prologue
    .safeParse(value)
    .error?.issues.find(
      (issue) =>
        !['custom', 'unrecognized_keys'].includes(issue.code) &&
        !issue.path.includes('effects')
    )
  if (issue)
    throw new Error(`${[path, ...issue.path].join('.')}: ${issue.message}`)
}

function parseWorld(text: string, locale: 'Chinese' | 'English'): WorldRecord {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON'
    throw new Error(`${locale} world JSON is invalid: ${message}`)
  }
  if (!isJsonObject(value))
    throw new Error(`${locale} world must be an object.`)
  const path = `${locale} world`
  const world: WorldRecord = {
    ...value,
    id: stringValue(value, 'id', path),
    name: stringValue(value, 'name', path),
    description: stringValue(value, 'description', path),
    version: stringValue(value, 'version', path),
    type: stringValue(value, 'type', path),
    available: booleanValue(value, 'available', path),
  }
  const coverImage = optionalString(value, 'coverImage', path)
  const defaultCharacter = optionalString(value, 'defaultCharacter', path)
  const createdAt = optionalString(value, 'createdAt', path)
  const updatedAt = optionalString(value, 'updatedAt', path)
  if (coverImage !== undefined) world.coverImage = coverImage
  if (defaultCharacter !== undefined) world.defaultCharacter = defaultCharacter
  if (value.initialPartyCharacterIds !== undefined) {
    world.initialPartyCharacterIds = parseStringArray(
      value.initialPartyCharacterIds,
      `${path}.initialPartyCharacterIds`
    )
  }
  if (value.prologue !== undefined)
    checkPrologue(value.prologue, `${path}.prologue`)
  if (createdAt !== undefined) world.createdAt = createdAt
  if (updatedAt !== undefined) world.updatedAt = updatedAt
  return world
}

export function parseWorldPair(
  zhText: string,
  enText: string
): ParsedWorldPair {
  try {
    const zh = parseWorld(zhText, 'Chinese')
    const en = parseWorld(enText, 'English')
    if (zh.id !== en.id)
      throw new Error('World IDs must match across languages.')
    const [ours, theirs] = [zh, en].map(({ prologue }) => {
      const { steps, pictures } = (prologue ?? {}) as Partial<Prologue>
      return `${steps?.length} ${pictures?.length ?? 0}`
    })
    if (ours !== theirs)
      throw new Error(
        'The prologue must have the same number of steps and pictures in both languages.'
      )
    return { pair: { zh, en }, error: null }
  } catch (error) {
    return {
      pair: null,
      error: error instanceof Error ? error.message : 'Unable to parse world.',
    }
  }
}

// Available controls listing and entry only; submitted content is public either way.
export function submissionNotice(available: boolean, revision: number) {
  return [
    `All Chinese and English content in revision ${revision} becomes public at once under the license CC BY 4.0, unless worlds/LICENSE in the repository names this world. This cannot be taken back.`,
    'Submit only what you may share.',
    'It opens a pull request. Players get the world a few minutes after it is merged.',
    available
      ? 'They will then see it in the adventure list and can enter it.'
      : 'Available is off: they will not see it in the adventure list and cannot enter it.',
  ].join(' ')
}

function patchRecord<T extends JsonObject>(record: T, patch: object): T {
  const next: JsonObject = { ...record }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete next[key]
    else next[key] = value as JsonValue
  }
  return next as T
}

export function updateWorldPair(
  pair: WorldPair,
  patches: {
    shared?: WorldSharedPatch
    zh?: WorldLocalizedPatch
    en?: WorldLocalizedPatch
  }
): WorldPair {
  return {
    zh: patchRecord(
      patchRecord(pair.zh, patches.shared ?? {}),
      patches.zh ?? {}
    ),
    en: patchRecord(
      patchRecord(pair.en, patches.shared ?? {}),
      patches.en ?? {}
    ),
  }
}

const NEW_PROLOGUE = {
  originAreaId: '',
  areaId: '',
  opening: { narrative: '', choices: ['', '', ''] },
  guide: '',
  steps: [{ story: '', effects: { end: true } }],
}

export function setPrologueEnabled(
  pair: WorldPair,
  enabled: boolean
): WorldPair {
  const shared = {
    prologue: enabled ? structuredClone(NEW_PROLOGUE) : undefined,
  }
  return {
    zh: patchRecord(pair.zh, shared),
    en: patchRecord(pair.en, shared),
  }
}

/** Changes the prologue of one language, or of both. */
export function editPrologue(
  pair: WorldPair,
  edit: (prologue: Prologue) => void,
  locale?: StudioLocale
): WorldPair {
  // One clone of both would keep a prologue that they still share.
  const next = { zh: structuredClone(pair.zh), en: structuredClone(pair.en) }
  for (const key of locale ? [locale] : (['zh', 'en'] as const))
    edit(next[key].prologue as unknown as Prologue)
  return next
}

/** The effects that the text describes, or the text itself while it describes none. */
export function parseEffects(text: string): JsonValue | undefined {
  if (!text.trim()) return undefined
  try {
    const value: unknown = JSON.parse(text)
    return isJsonObject(value) ? value : text
  } catch {
    return text
  }
}

/** What is wrong with the effects of a step, or nothing. */
export function effectsIssue(value: unknown): string | null {
  if (value === undefined) return null
  if (!isJsonObject(value)) return 'This is not a JSON object yet.'
  const issue = prologueEffects.safeParse(value).error?.issues[0]
  return issue ? `${issue.path.join('.')} ${issue.message}`.trim() : null
}
