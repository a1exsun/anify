import { MAX_MODEL_BYTES } from '@anify/module-contract/check'
import { publication, publicationIssues, ROOM_FILES, roomKey } from '@anify/module-contract/publish-room'
import type { Room } from '@anify/module-contract/room'
import { DurableObject } from 'cloudflare:workers'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { connectModules, isSigned, type ModulesEnv } from './github.ts'

type Modules = NonNullable<Awaited<ReturnType<typeof connectModules>>>

/** Gives players exactly the rooms on main of the repository of the modules. There is one instance. */
export class RoomPublisher extends DurableObject<ModulesEnv> {
  /** The runtime runs one alarm at a time, and one that is set meanwhile afterwards. So no push is missed. */
  async request(): Promise<void> {
    await this.ctx.storage.setAlarm(Date.now())
  }

  async alarm(): Promise<void> {
    try {
      const modules = await connectModules(this.env)
      if (modules) await this.publish(modules)
    } catch (error) {
      console.error('The rooms could not be published', error)
      if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + 60_000)
    }
  }

  private async publish(modules: Modules): Promise<void> {
    const commit = await modules.main()
    const folder = (await modules.folder(commit)).find(({ path, type }) => path === 'rooms' && type === 'tree')
    const rooms = new Map((folder ? await modules.folder(folder.sha) : []).filter(({ type }) => type === 'tree').map(({ path, sha }) => [path, sha]))
    // KV may answer with what it held a minute ago, so what was done here counts as well.
    const done = (await this.ctx.storage.get<Map<string, string>>('done')) ?? new Map<string, string>()
    const listed = await this.listed()

    const refused: Array<[id: string, issue: string]> = []
    for (const [id, sha] of rooms) {
      if (listed.get(id) === sha && done.get(id) === sha) continue
      const { issues, room, model, preview } = await this.read(modules, id, sha)
      if (issues.length > 0) {
        refused.push([id, issues[0]])
        continue
      }
      const { files, entry } = await publication(room as Room, model, preview)
      for (const { key, bytes, type, sha256 } of files) {
        await this.env.PUBLIC_FILES.put(key, bytes, { httpMetadata: { contentType: type }, sha256 })
      }
      await this.ctx.storage.put('done', done.set(id, sha))
      await this.env.WORLD_DATA.put(entry.key, entry.value, { metadata: { tree: sha } })
    }
    for (const id of new Set([...listed.keys(), ...done.keys()])) {
      if (rooms.has(id)) continue
      await this.env.WORLD_DATA.delete(roomKey(id))
      done.delete(id)
      await this.ctx.storage.put('done', done)
    }
    // Last, so that a wrong room does not keep the others waiting.
    for (const [id, issue] of refused) await modules.refuse(commit, id, issue)
  }

  /** The rooms that players get, each with the version of its folder in Git. */
  private async listed(): Promise<Map<string, string | undefined>> {
    const rooms = new Map<string, string | undefined>()
    const prefix = roomKey('')
    let cursor: string | undefined
    do {
      const page: KVNamespaceListResult<{ tree?: string }> = await this.env.WORLD_DATA.list({ prefix, cursor })
      for (const { name, metadata } of page.keys) rooms.set(name.slice(prefix.length), metadata?.tree)
      cursor = page.list_complete ? undefined : page.cursor
    } while (cursor)
    return rooms
  }

  private async read(modules: Modules, id: string, sha: string) {
    const none = new Uint8Array()
    const wrong = (issue: string) => ({ issues: [issue], room: undefined, model: none, preview: none })
    const entries = await modules.folder(sha)
    const found = ROOM_FILES.map((name) => entries.find(({ path, type }) => path === name && type === 'blob'))
    if (entries.length !== ROOM_FILES.length || found.includes(undefined)) return wrong(`must hold exactly ${ROOM_FILES.join(', ')}`)
    // Before anything is downloaded.
    const large = found.find((entry) => entry!.size! > MAX_MODEL_BYTES)
    if (large) return wrong(`${large.path}: is ${large.size} bytes; the maximum is ${MAX_MODEL_BYTES}`)
    const [text, model, preview] = await Promise.all(found.map((entry) => modules.file(entry!.sha)))
    let room: unknown
    try {
      room = JSON.parse(new TextDecoder().decode(text))
    } catch {
      return wrong('room.json: is not JSON')
    }
    return { issues: publicationIssues(id, room, model, preview), room, model, preview }
  }
}

/** Where GitHub tells of every push. */
export const pushes = new Hono<{ Bindings: ModulesEnv }>()

// GitHub sends at most 25 MB.
pushes.post('/', bodyLimit({ maxSize: 25 * 1024 * 1024 }), async (c) => {
  const secret = c.env.GITHUB_WEBHOOK_SECRET
  const body = await c.req.arrayBuffer()
  if (!secret || !(await isSigned(secret, c.req.header('X-Hub-Signature-256'), body))) return c.json({ error: 'Not signed by GitHub' }, 401)
  if (c.req.header('X-GitHub-Event') === 'push' && JSON.parse(new TextDecoder().decode(body)).ref === 'refs/heads/main') {
    await c.env.ROOM_PUBLISHER.getByName('main').request()
  }
  return c.body(null, 202)
})
