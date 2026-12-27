// The drafts of a player, for the page in the game where they build them. Web passes the requests on.
import { holdsEmail } from '@anify/module-contract/email'
import { Hono } from 'hono'
import type { StudioWorkerContext } from '../auth.ts'
import { separateOrigin } from '../../shared/isolated-origin.ts'
import { beginDraft } from './draft.ts'
import { submit } from './submit.ts'
import { GUIDES, isKind, LICENCE, record } from './tools.ts'

type Row = { id: string; kind: 'room' | 'world'; name: string; changedAt: string; hasCover: number; state: string; pullRequest: string | null }

const DRAFTS = `SELECT id, kind, name, strftime('%Y-%m-%dT%H:%M:%SZ', updated_at) AS changedAt, has_cover AS hasCover, state, pull_request AS pullRequest
  FROM module_drafts WHERE owner_uid = ?1`

const shown = (env: Env, { hasCover, ...row }: Row) => ({ ...row, preview: hasCover ? `${env.STUDIO_ORIGIN}/room/${row.id}/preview.jpg` : null })

/** Nothing for a draft of somebody else, just as for one that does not exist. */
const own = (env: Env, uid: string, id: string) => env.CONTENT_DB.prepare(`${DRAFTS} AND id = ?2`).bind(uid, id).first<Row>()

/** With the link that changes the draft, so only for its owner. */
const opened = async (env: Env, row: Row) => ({ ...shown(env, row), link: await env.MODULE_DRAFT.getByName(row.id).link(), guide: GUIDES[row.kind] })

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
  const { kind } = record(await c.req.json().catch(() => null))
  if (!isKind(kind)) return c.json({ error: 'kind' }, 400)
  if (!separateOrigin(c.env)) return c.json({ error: 'off' }, 503)
  const id = await beginDraft(c.env, uid, kind)
  return id ? c.json(await opened(c.env, (await own(c.env, uid, id))!), 201) : c.json({ error: 'too_many_drafts' }, 409)
})

drafts.get('/:id', async (c) => {
  const row = await own(c.env, c.get('auth').uid, c.req.param('id'))
  if (!row) return c.json({ error: 'not_found' }, 404)
  return separateOrigin(c.env) ? c.json(await opened(c.env, row)) : c.json({ error: 'off' }, 503)
})

drafts.post('/:id/submit', async (c) => {
  const { uid } = c.get('auth')
  const id = c.req.param('id')
  if (!(await own(c.env, uid, id))) return c.json({ error: 'not_found' }, 404)
  const { licence, author } = record(await c.req.json().catch(() => null))
  if (licence !== LICENCE) return c.json({ error: 'licence' }, 400)
  const name = typeof author === 'string' ? author.trim() : ''
  if (!name || name.length > 80 || holdsEmail(name)) return c.json({ error: 'author' }, 400)
  const result = await submit(c.env, uid, id, name)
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

const STATUS = { not_found: 404, id_taken: 409, too_many_open: 409, issues: 422, busy: 429, no_repository: 503 } as const
