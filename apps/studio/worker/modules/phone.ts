// What the page on the phone and a trial read and write. The address holds the key of the draft, which only the isolated origin serves, or for a trial
// only its ID, which Studio serves. The page has the origin null.
import { MAX_MODEL_BYTES, previewIssues } from '@anify/module-contract/check'
import { MAX_PICTURE_BYTES, MAX_PICTURES as MAX_WORLD_PICTURES, pictureIssues } from '@anify/module-contract/publish-world'
import { draftRoom } from '@anify/module-contract/room'
import { WorkerEntrypoint } from 'cloudflare:workers'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { cors } from 'hono/cors'
import { z } from 'zod'
import { GALLERY } from '../../shared/gallery.ts'
import { separateOrigin } from '../../shared/isolated-origin.ts'
import { draftId } from './draft.ts'
import { record } from './tools.ts'

const MAX_ROOM_LENGTH = 64 * 1024
const MAX_WORLD_BYTES = 900_000
export const KEY = '/:draft{[A-Za-z0-9_-]{43}}'
const ID = '/:draft{[A-Za-z0-9_-]{32}}'
const KEY_OR_ID = '/:draft{[A-Za-z0-9_-]{32}(?:[A-Za-z0-9_-]{11})?}'

const byKey = async (env: Env, key: string) => env.MODULE_DRAFT.getByName(await draftId(key))
const byKeyOrId = async (env: Env, draft: string) => (draft.length === 32 ? env.MODULE_DRAFT.getByName(draft) : byKey(env, draft))

/** The name of the one script of a page in its policy. */
async function hashOf(page: string): Promise<string> {
  const [, script] = /<script>([\s\S]*?)<\/script>/.exec(page) ?? []
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(script))
  return `'sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}'`
}

const policy = (link: string, script: string) => [
  'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox',
  "default-src 'none'",
  // That script adds the code of the AI. Nothing else in the page runs, also not in a frame inside, whose own policy this becomes.
  `script-src ${script} 'strict-dynamic'`,
  "style-src 'unsafe-inline'",
  // three.js reads the pictures inside a model through blob: and data:, which lead nowhere else.
  `img-src blob: data: ${link}/`,
  `connect-src blob: data: ${link} ${link}/ ${link.replace(/^http/, 'ws')}/`,
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

const STALE = { issues: ['Another page changed the draft meanwhile, so this one was out of date. The next run begins with the draft as it is now'] }

/** The version of the draft that the page changed. */
const versionOf = (form: FormData) => Number(form.get('version') ?? NaN)

const bytes = async (file: File) => new Uint8Array(await file.arrayBuffer())

/** Web shows and visits a draft without another check, so its room.json has the right form from here on. */
async function readDraft(form: FormData) {
  const issues: string[] = []
  const [text, modelFile, coverFile] = ['room', 'model', 'cover'].map((name) => form.get(name))
  let source: unknown
  try {
    if (typeof text === 'string' && text.length <= MAX_ROOM_LENGTH) source = JSON.parse(text)
  } catch { /* Refused below. */ }
  const room = draftRoom.safeParse(source)
  if (room.error) issues.push(`room.json: ${z.prettifyError(room.error)}`)
  const model = modelFile instanceof File ? await bytes(modelFile) : new Uint8Array()
  if (model.length > MAX_MODEL_BYTES) issues.push(`room.glb: is ${model.length} bytes; the maximum is ${MAX_MODEL_BYTES}`)
  if (new TextDecoder().decode(model.subarray(0, 4)) !== 'glTF') issues.push('room.glb: is not a glTF binary file')
  const cover = coverFile === null ? undefined : coverFile instanceof File ? await bytes(coverFile) : new Uint8Array()
  if (cover) issues.push(...previewIssues(cover))
  return { issues, room: room.data, model, cover }
}

/** Any origin may read a draft, and nothing keeps it. */
function open(app: Hono<{ Bindings: Env & { ASSETS: Fetcher } }>) {
  app.use(cors({ origin: '*', allowMethods: ['GET', 'PUT'] }))
  app.use(async (c, next) => {
    await next()
    c.header('Cache-Control', 'no-store')
    c.header('Cross-Origin-Resource-Policy', 'cross-origin')
    c.header('Referrer-Policy', 'no-referrer')
    c.header('X-Content-Type-Options', 'nosniff')
  })
  return app
}

/** What the drafts of rooms and worlds have in common. */
function pages(kind: 'room' | 'world') {
  const app = new Hono<{ Bindings: Env & { ASSETS: Fetcher } }>()

  app.get(`${KEY}/socket`, async (c) =>
    c.req.header('Upgrade') === 'websocket' ? (await byKey(c.env, c.req.param('draft'))).fetch(c.req.raw) : c.text('Expected a WebSocket', 426)
  )

  open(app)

  app.get(KEY, async (c) => {
    const key = c.req.param('draft')
    if ((await (await byKey(c.env, key)).kind()) !== kind) return c.text('这份草稿已经不在了。This draft is gone.', 404)
    const page = await (await c.env.ASSETS.fetch(new URL(`/${kind}`, c.req.url))).text()
    // The page leads to the trial with the ID and never passes on the key.
    const body = new HTMLRewriter().on('#visit', { async element(link) { link.setAttribute('data-draft', await draftId(key)) } }).transform(new Response(page)).body
    return new Response(body, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': policy(`${c.env.GAME_ORIGIN}/${kind}/${key}`, await hashOf(page)) } })
  })
  return app
}

export const rooms = pages('room')

rooms.get(`${KEY_OR_ID}/:file{room\\.json|room\\.glb|preview\\.jpg}`, async (c) => {
  const { draft, file } = c.req.param()
  const saved = await (await byKeyOrId(c.env, draft)).read()
  if (!saved) return c.json({ error: 'Not found' }, 404)
  const link = `${draft.length === 32 ? c.env.STUDIO_ORIGIN : c.env.GAME_ORIGIN}/room/${draft}`
  if (file === 'room.json') return c.json({ ...saved.room, version: saved.version, model: `${link}/room.glb`, preview: saved.cover ? `${link}/preview.jpg` : null })
  if (file === 'room.glb') return c.body(saved.model, 200, { 'Content-Type': 'model/gltf-binary' })
  return saved.cover ? c.body(saved.cover, 200, { 'Content-Type': 'image/jpeg' }) : c.json({ error: 'Not found' }, 404)
})

rooms.put(`${KEY}/draft`, bodyLimit({
  // The three files and what the form adds around them.
  maxSize: MAX_MODEL_BYTES + 256 * 1024,
  onError: (c) => c.json({ issues: ['The room is too large'] }, 413),
}), async (c) => {
  const form = await c.req.formData().catch(() => null)
  if (!form) return c.json({ issues: ['The form could not be read'] }, 400)
  const { issues, room, model, cover } = await readDraft(form)
  if (issues.length > 0 || !room) return c.json({ issues }, 400)
  const saved = await (await byKey(c.env, c.req.param('draft'))).save(versionOf(form), room, model, cover)
  if (!saved) return c.json({ error: 'Not found' }, 404)
  return 'stale' in saved ? c.json(STALE, 409) : c.json(saved)
})

export const worlds = pages('world')

worlds.get(`${KEY}/draft`, async (c) => {
  const { version, world, pictures } = await (await byKey(c.env, c.req.param('draft'))).world()
  if (!world) return c.json({ error: 'Not found' }, 404)
  return c.json({ version, world: JSON.parse(new TextDecoder().decode(world)), pictures })
})

worlds.get(`${KEY}/world.json`, async (c) => {
  const { world } = await (await byKey(c.env, c.req.param('draft'))).world()
  return world ? c.body(new Uint8Array(world), 200, { 'Content-Type': 'application/json' }) : c.json({ error: 'Not found' }, 404)
})

const pictureType = (path: string) => ({ 'Content-Type': path.endsWith('.webp') ? 'image/webp' : 'image/jpeg' })

worlds.get(`${KEY}/pictures/:name`, async (c) => {
  const { draft, name } = c.req.param()
  const picture = await (await byKey(c.env, draft)).picture(`pictures/${name}`)
  return picture ? c.body(new Uint8Array(picture), 200, pictureType(name)) : c.json({ error: 'Not found' }, 404)
})

/** The cover for the list of drafts. Of the pictures, whoever has only the ID gets this one alone. */
worlds.get(`${ID}/cover`, async (c) => {
  const cover = await c.env.MODULE_DRAFT.getByName(c.req.param('draft')).worldCover()
  return cover ? c.body(new Uint8Array(cover.picture), 200, pictureType(cover.path)) : c.json({ error: 'Not found' }, 404)
})

/** A picture of the website, which the page may show and read only from here. */
worlds.get(`${KEY}/site/:path{.+}`, async (c) => {
  const path = `/${c.req.param('path')}`
  if (GALLERY.some((picture) => picture.path === path)) {
    const { body, headers } = await c.env.ASSETS.fetch(new URL(`/gallery${path}`, c.req.url))
    return new Response(body, { headers: { 'Content-Type': headers.get('Content-Type')! } })
  }
  // Those that somebody published. The bucket also holds private files.
  const file = /^\/r2\/modules\/worlds\/[0-9a-f]{64}\.(?:jpg|webp)$/.test(path) && (await c.env.PUBLIC_FILES.get(path.slice('/r2/'.length)))
  return file ? c.body(file.body, 200, pictureType(path)) : c.json({ error: 'Not found' }, 404)
})

/** Web asks for it when somebody opens the link that tries out the world. */
worlds.get(`${KEY_OR_ID}/trial`, async (c) => {
  const trial = await (await byKeyOrId(c.env, c.req.param('draft'))).trial()
  return trial ? c.json(trial) : c.json({ error: 'Not found' }, 404)
})

/** The world as JSON, the paths of all its pictures, and those pictures that are new. It may be unfinished, but it must be a world with small pictures. */
async function readWorld(form: FormData) {
  const issues: string[] = []
  const [text, list] = ['world', 'pictures'].map((name) => form.get(name))
  let source: unknown
  let paths: unknown
  try {
    source = JSON.parse(String(text))
    paths = JSON.parse(String(list))
  } catch { /* Refused below. */ }
  const world = new TextEncoder().encode(String(text))
  if (typeof record(source).worldId !== 'string') issues.push('world.json: is no world')
  if (world.length > MAX_WORLD_BYTES) issues.push(`world.json: is ${world.length} bytes; the maximum is ${MAX_WORLD_BYTES}`)
  const names = Array.isArray(paths) ? paths.map(String) : []
  if (!Array.isArray(paths) || names.length > MAX_WORLD_PICTURES) issues.push(`pictures: must be a list of at most ${MAX_WORLD_PICTURES}`)
  const files = new Map<string, Uint8Array<ArrayBuffer>>()
  for (const file of form.getAll('file')) {
    if (!(file instanceof File) || !names.includes(file.name)) issues.push('pictures: a file is not in the list')
    else files.set(file.name, await bytes(file))
  }
  for (const [path, content] of files) issues.push(...pictureIssues(path, content))
  const { zh, en } = record(record(source).locales)
  const first = (field: 'name' | 'coverImage') => [zh, en].map((locale) => record(record(record(locale).metadata).world)[field]).find((value) => typeof value === 'string' && value !== '')
  return { issues, shown: { name: String(first('name') ?? '').slice(0, 80), cover: String(first('coverImage') ?? '') }, world, names, files }
}

worlds.put(`${KEY}/draft`, bodyLimit({
  // Everything at once, and what the form adds around it.
  maxSize: MAX_WORLD_BYTES + MAX_WORLD_PICTURES * MAX_PICTURE_BYTES + 256 * 1024,
  onError: (c) => c.json({ issues: ['The world is too large'] }, 413),
}), async (c) => {
  const form = await c.req.formData().catch(() => null)
  if (!form) return c.json({ issues: ['The form could not be read'] }, 400)
  const { issues, shown, world, names, files } = await readWorld(form)
  if (issues.length > 0) return c.json({ issues }, 400)
  const saved = await (await byKey(c.env, c.req.param('draft'))).saveWorld(versionOf(form), shown, world, names, files)
  if (!saved) return c.json({ error: 'Not found' }, 404)
  if ('stale' in saved) return c.json(STALE, 409)
  if ('missing' in saved) return c.json({ issues: saved.missing.map((path) => `${path}: was never sent`) }, 400)
  return c.json(saved)
})

/** What the ID of a character shows, on Studio alone. Its owner reads and changes it with their sign-in, in drafts.ts. */
export const characters = open(new Hono())

characters.get(`${ID}/portrait.webp`, async (c) => {
  const portrait = await c.env.MODULE_DRAFT.getByName(c.req.param('draft')).portrait()
  return portrait ? c.body(portrait, 200, { 'Content-Type': 'image/webp' }) : c.json({ error: 'Not found' }, 404)
})

/** Web asks for it before somebody talks to the character to try it out. */
characters.get(`${ID}/trial`, async (c) => {
  const trial = await c.env.MODULE_DRAFT.getByName(c.req.param('draft')).characterTrial()
  return trial ? c.json(trial) : c.json({ error: 'Not found' }, 404)
})

const drafts = new Hono().route('/room', rooms).route('/world', worlds)

/** For the isolated origin alone, over its binding DRAFTS. No public request can arrive here. */
export class DraftEntrypoint extends WorkerEntrypoint<Env> {
  async fetch(request: Request): Promise<Response> {
    return separateOrigin(this.env) ? drafts.fetch(request, this.env, this.ctx) : new Response(null, { status: 404 })
  }
}
