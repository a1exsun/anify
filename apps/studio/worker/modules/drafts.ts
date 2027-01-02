// The drafts of a player, for the page in the game where they build them. Web passes the requests on.
import { holdsEmail } from '@anify/module-contract/email'
import { characterModelIssues } from '@anify/module-contract/check-character-model'
import { emailIssues, type Kind } from '@anify/module-contract/modules'
import type { Place } from '@anify/module-contract/place'
import { cleanPortrait, draftIssues, MODEL_FILE, portraitIssues } from '@anify/module-contract/publish-character'
import type { DraftCharacter } from '@anify/module-contract/character'
import { place as placeFormat } from '@anify/module-contract/room'
import { CHARACTER_MODEL, MAX_PORTRAIT_BYTES } from '@anify/module-contract/character-limits'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { StudioWorkerContext } from '../auth.ts'
import { separateOrigin } from '../../shared/isolated-origin.ts'
import { takenApartments } from './apartments.ts'
import { beginDraft, putPlace, type Card } from './draft.ts'
import { submit } from './submit.ts'
import { guideOf, isKind, LICENCE, record } from './tools.ts'

type Row = { id: string; kind: Kind; name: string; changedAt: string; version: number; hasCover: number; changed: number; state: string; pullRequest: string | null; place: string | null }

const DRAFTS = `SELECT id, kind, name, strftime('%Y-%m-%dT%H:%M:%SZ', updated_at) AS changedAt, version, has_cover AS hasCover, state <> 'draft' AND version > submitted_version AS changed, state, pull_request AS pullRequest, place
  FROM module_drafts WHERE owner_uid = ?1`

const PICTURES = { room: 'preview.jpg', world: 'cover', character: 'portrait.webp' }
/** Where the picture of a draft is, for anybody who has its ID. The address changes with the version, so no page shows an old one. */
const address = (env: Env, id: string, kind: Kind, version: number) => `${env.STUDIO_ORIGIN}/${kind}/${id}/${PICTURES[kind]}?v=${version}`

/** `changed` says that the draft holds something that its last submission does not. */
const shown = (env: Env, { hasCover, changed, version, place, ...row }: Row) => ({ ...row, place: place === null ? null : JSON.parse(place) as Place, changed: Boolean(changed), preview: hasCover ? address(env, row.id, row.kind, version) : null })

/** Nothing for a draft of somebody else, just as for one that does not exist. */
const own = (env: Env, uid: string, id: string) => env.CONTENT_DB.prepare(`${DRAFTS} AND id = ?2`).bind(uid, id).first<Row>()

/** With the link that changes the draft, so only for its owner. */
const opened = async (env: Env, row: Row) => {
  const draft = shown(env, row)
  return { ...draft, link: await env.MODULE_DRAFT.getByName(row.id).link(), guide: guideOf(row.kind, draft.place) }
}

/** Characters run no code, so they need no address of their own. */
const isOff = (env: Env, kind: Kind) => kind !== 'character' && !separateOrigin(env)

/** Behind the sign-in of index.ts. Every refusal is a code, which Web puts into words. */
export const drafts = new Hono<StudioWorkerContext>()

drafts.use(async (c, next) => {
  await next()
  c.header('Cache-Control', 'no-store')
})

drafts.get('/', async (c) => {
  const { results } = await c.env.CONTENT_DB.prepare(`${DRAFTS} ORDER BY updated_at DESC`).bind(c.get('auth').uid).all<Row>()
  return c.json({ drafts: results.map((row) => shown(c.env, row)) })
})

drafts.post('/', async (c) => {
  const { uid } = c.get('auth')
  const { kind, place } = record(await c.req.json().catch(() => null))
  if (!isKind(kind)) return c.json({ error: 'kind' }, 400)
  const chosen = kind === 'room' ? placeFormat.safeParse(place) : undefined
  if (chosen?.error) return c.json({ error: 'place' }, 400)
  if (isOff(c.env, kind)) return c.json({ error: 'off' }, 503)
  const id = await beginDraft(c.env, uid, kind, chosen?.data)
  return id ? c.json(await opened(c.env, (await own(c.env, uid, id))!), 201) : c.json({ error: 'too_many_drafts' }, 409)
})

/** For the choice of a door. What a draft names is not taken before it is submitted. */
drafts.get('/apartments', async (c) => c.json({ taken: await takenApartments(c.env, c.get('auth').uid) }))

drafts.get('/:id', async (c) => {
  const row = await own(c.env, c.get('auth').uid, c.req.param('id'))
  if (!row) return c.json({ error: 'not_found' }, 404)
  return isOff(c.env, row.kind) ? c.json({ error: 'off' }, 503) : c.json(await opened(c.env, row))
})

drafts.put('/:id/place', async (c) => {
  const row = await own(c.env, c.get('auth').uid, c.req.param('id'))
  if (row?.kind !== 'room') return c.json({ error: 'not_found' }, 404)
  const { data: place } = placeFormat.safeParse(await c.req.json().catch(() => null))
  if (!place) return c.json({ error: 'place' }, 400)
  await putPlace(c.env, row.id, place)
  return c.body(null, 204)
})

/** Here the version is the one that the portrait came with. */
const card = (env: Env, id: string, { portrait, ...rest }: Card) => ({ ...rest, portrait: portrait === null ? null : address(env, id, 'character', portrait) })

drafts.get('/:id/character', async (c) => {
  const row = await own(c.env, c.get('auth').uid, c.req.param('id'))
  const saved = row && (await c.env.MODULE_DRAFT.getByName(row.id).card())
  return saved ? c.json(card(c.env, row.id, saved)) : c.json({ error: 'not_found' }, 404)
})

/** Only for its owner, because whoever has the ID could take the model of a character that nobody has published. */
drafts.get(`/:id/${MODEL_FILE}`, async (c) => {
  const row = await own(c.env, c.get('auth').uid, c.req.param('id'))
  const model = row?.kind === 'character' && (await c.env.MODULE_DRAFT.getByName(row.id).model())
  return model ? c.body(model, 200, { 'Content-Type': 'model/gltf-binary' }) : c.json({ error: 'not_found' }, 404)
})

/** A file of the form. Nothing keeps the last one, and an empty text deletes it. */
async function fileIn(form: FormData, name: string): Promise<Uint8Array<ArrayBuffer> | null | undefined> {
  const file = form.get(name)
  return file === null ? undefined : file === '' ? null : new Uint8Array(await new Response(file).arrayBuffer())
}

drafts.put('/:id/character', bodyLimit({
  // The portrait, the 3D model, the card and what the form adds around them.
  maxSize: MAX_PORTRAIT_BYTES + CHARACTER_MODEL.bytes + 256 * 1024,
  onError: (c) => c.json({ error: 'too_large' }, 413),
}), async (c) => {
  const row = await own(c.env, c.get('auth').uid, c.req.param('id'))
  if (row?.kind !== 'character') return c.json({ error: 'not_found' }, 404)
  if (!(await c.env.SAVE_LIMIT.limit({ key: c.get('auth').uid })).success) return c.json({ error: 'busy' }, STATUS.busy)
  const form = await c.req.formData().catch(() => null)
  const refuse = (...issues: string[]) => c.json({ error: 'character', issues }, 400)
  if (!form) return refuse('source: could not be read')
  let source: unknown
  try {
    source = JSON.parse(String(form.get('character')))
  } catch { /* Refused below. */ }
  const [picture, model] = [await fileIn(form, 'portrait'), await fileIn(form, 'model')]
  const portrait = picture && cleanPortrait(picture)
  const issues = [
    ...draftIssues(source),
    ...(portrait ? portraitIssues(portrait) : []),
    ...(model ? [...characterModelIssues(model), ...emailIssues(MODEL_FILE, model)] : []),
  ]
  if (issues.length > 0) return refuse(...issues)
  const saved = await c.env.MODULE_DRAFT.getByName(row.id).saveCharacter(Number(form.get('version') ?? NaN), source as DraftCharacter, { portrait, model })
  if (!saved) return c.json({ error: 'not_found' }, 404)
  return 'stale' in saved ? c.json({ error: 'stale' }, 409) : c.json(card(c.env, row.id, saved))
})

drafts.post('/:id/submit', async (c) => {
  const { uid } = c.get('auth')
  const id = c.req.param('id')
  if (!(await own(c.env, uid, id))) return c.json({ error: 'not_found' }, 404)
  const { licence, author, version } = record(await c.req.json().catch(() => null))
  if (licence !== LICENCE) return c.json({ error: 'licence' }, 400)
  const name = typeof author === 'string' ? author.trim() : ''
  if (!name || name.length > 80 || holdsEmail(name)) return c.json({ error: 'author' }, 400)
  if (typeof version !== 'number') return c.json({ error: 'version' }, 400)
  const result = await submit(c.env, uid, id, { author: name, version })
  if (!('refused' in result)) return c.json(result)
  const { code, issues, pullRequests } = result.refused
  return c.json({ error: code, issues, pullRequests }, STATUS[code])
})

drafts.delete('/:id', async (c) => {
  const row = await own(c.env, c.get('auth').uid, c.req.param('id'))
  if (!row) return c.json({ error: 'not_found' }, 404)
  await c.env.MODULE_DRAFT.getByName(row.id).remove()
  return c.body(null, 204)
})

const STATUS = { place: 400, not_found: 404, stale: 409, id_taken: 409, unit_taken: 409, too_many_open: 409, issues: 422, busy: 429, no_repository: 503 } as const
