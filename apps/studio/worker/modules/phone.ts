// What the page on the phone and a trial read and write. The ID in the address is the key, and the page has the origin null.
import { MAX_MODEL_BYTES, previewIssues } from '@anify/module-contract/check'
import type { Kind } from '@anify/module-contract/modules'
import { MAX_PICTURE_BYTES, MAX_PICTURES as MAX_WORLD_PICTURES, pictureIssues } from '@anify/module-contract/publish-world'
import { draftRoom } from '@anify/module-contract/room'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { cors } from 'hono/cors'
import { z } from 'zod'
import { GALLERY } from '../../shared/gallery.ts'
import { draftLink } from './draft.ts'
import { record } from './tools.ts'

const MAX_ROOM_LENGTH = 64 * 1024
const MAX_WORLD_BYTES = 900_000
const DRAFT = '/:draft{[A-Za-z0-9_-]{32}}'

const policy = (link: string) => [
  'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox',
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  // three.js reads the pictures inside a model through blob: and data:, which lead nowhere else.
  `img-src blob: data: ${link}/`,
  `connect-src blob: data: ${link}/ ${link.replace(/^http/, 'ws')}/`,
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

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

/** What the drafts of both kinds have in common. */
function pages(kind: Kind) {
  const app = new Hono<{ Bindings: Env & { ASSETS: Fetcher } }>()

  app.get(`${DRAFT}/socket`, (c) =>
    c.req.header('Upgrade') === 'websocket' ? c.env.MODULE_DRAFT.getByName(c.req.param('draft')).fetch(c.req.raw) : c.text('Expected a WebSocket', 426)
  )

  app.use(cors({ origin: '*', allowMethods: ['GET', 'PUT'] }))
  app.use(async (c, next) => {
    await next()
    c.header('Cache-Control', 'no-store')
    c.header('Cross-Origin-Resource-Policy', 'cross-origin')
    c.header('Referrer-Policy', 'no-referrer')
    c.header('X-Content-Type-Options', 'nosniff')
  })

  app.get(DRAFT, async (c) => {
    const id = c.req.param('draft')
    if ((await c.env.MODULE_DRAFT.getByName(id).kind()) !== kind) return c.text('这份草稿已经不在了。This draft is gone.', 404)
    const page = await c.env.ASSETS.fetch(new URL(`/${kind}`, c.req.url))
    return new Response(page.body, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': policy(draftLink(c.env, id, kind)) } })
  })
  return app
}

export const rooms = pages('room')

rooms.get(`${DRAFT}/:file{room\\.json|room\\.glb|preview\\.jpg}`, async (c) => {
  const { draft, file } = c.req.param()
  const saved = await c.env.MODULE_DRAFT.getByName(draft).read()
  if (!saved) return c.json({ error: 'Not found' }, 404)
  const link = draftLink(c.env, draft, 'room')
  if (file === 'room.json') return c.json({ ...saved.room, model: `${link}/room.glb`, preview: `${link}/preview.jpg` })
  if (file === 'room.glb') return c.body(saved.model, 200, { 'Content-Type': 'model/gltf-binary' })
  return saved.cover ? c.body(saved.cover, 200, { 'Content-Type': 'image/jpeg' }) : c.json({ error: 'Not found' }, 404)
})

rooms.put(`${DRAFT}/draft`, bodyLimit({
  // The three files and what the form adds around them.
  maxSize: MAX_MODEL_BYTES + 256 * 1024,
  onError: (c) => c.json({ issues: ['The room is too large'] }, 413),
}), async (c) => {
  const form = await c.req.formData().catch(() => null)
  if (!form) return c.json({ issues: ['The form could not be read'] }, 400)
  const { issues, room, model, cover } = await readDraft(form)
  if (issues.length > 0 || !room) return c.json({ issues }, 400)
  return (await c.env.MODULE_DRAFT.getByName(c.req.param('draft')).save(room, model, cover)) ? c.body(null, 204) : c.json({ error: 'Not found' }, 404)
})

export const worlds = pages('world')

worlds.get(`${DRAFT}/draft`, async (c) => {
  const { world, pictures } = await c.env.MODULE_DRAFT.getByName(c.req.param('draft')).world()
  if (!world) return c.json({ error: 'Not found' }, 404)
  return c.json({ world: JSON.parse(new TextDecoder().decode(world)), pictures })
})

worlds.get(`${DRAFT}/world.json`, async (c) => {
  const { world } = await c.env.MODULE_DRAFT.getByName(c.req.param('draft')).world()
  return world ? c.body(new Uint8Array(world), 200, { 'Content-Type': 'application/json' }) : c.json({ error: 'Not found' }, 404)
})

worlds.get(`${DRAFT}/pictures/:name`, async (c) => {
  const { draft, name } = c.req.param()
  const picture = await c.env.MODULE_DRAFT.getByName(draft).picture(`pictures/${name}`)
  return picture ? c.body(new Uint8Array(picture), 200, { 'Content-Type': name.endsWith('.webp') ? 'image/webp' : 'image/jpeg' }) : c.json({ error: 'Not found' }, 404)
})

/** A picture of the website, which the page may show and read only from here. */
worlds.get(`${DRAFT}/site/:path{.+}`, async (c) => {
  const path = `/${c.req.param('path')}`
  if (GALLERY.some((picture) => picture.path === path)) {
    const { body, headers } = await c.env.ASSETS.fetch(new URL(`/gallery${path}`, c.req.url))
    return new Response(body, { headers: { 'Content-Type': headers.get('Content-Type')! } })
  }
  // Those that somebody published. The bucket also holds private files.
  const file = /^\/r2\/modules\/worlds\/[0-9a-f]{64}\.(?:jpg|webp)$/.test(path) && (await c.env.PUBLIC_FILES.get(path.slice('/r2/'.length)))
  return file ? c.body(file.body, 200, { 'Content-Type': path.endsWith('.webp') ? 'image/webp' : 'image/jpeg' }) : c.json({ error: 'Not found' }, 404)
})

/** Web asks for it when somebody opens the link that tries out the world. */
worlds.get(`${DRAFT}/trial`, async (c) => {
  const trial = await c.env.MODULE_DRAFT.getByName(c.req.param('draft')).trial()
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
  const [name = ''] = [zh, en].map((locale) => record(record(record(locale).metadata).world).name).filter((value) => typeof value === 'string' && value !== '')
  return { issues, name: String(name).slice(0, 80), world, names, files }
}

worlds.put(`${DRAFT}/draft`, bodyLimit({
  // Everything at once, and what the form adds around it.
  maxSize: MAX_WORLD_BYTES + MAX_WORLD_PICTURES * MAX_PICTURE_BYTES + 256 * 1024,
  onError: (c) => c.json({ issues: ['The world is too large'] }, 413),
}), async (c) => {
  const form = await c.req.formData().catch(() => null)
  if (!form) return c.json({ issues: ['The form could not be read'] }, 400)
  const { issues, name, world, names, files } = await readWorld(form)
  if (issues.length > 0) return c.json({ issues }, 400)
  const saved = await c.env.MODULE_DRAFT.getByName(c.req.param('draft')).saveWorld(name, world, names, files)
  if (!saved) return c.json({ error: 'Not found' }, 404)
  if ('missing' in saved) return c.json({ issues: saved.missing.map((path) => `${path}: was never sent`) }, 400)
  return c.json(saved)
})
