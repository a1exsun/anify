import { entryKey, folderIssues, KINDS, moduleFolder, moduleIssues, modulePublication, type Files, type Kind } from '@anify/module-contract/modules'
import type { Place } from '@anify/module-contract/place'
import type { Room } from '@anify/module-contract/room'
import { TRIAL, worldKey } from '@anify/module-contract/trial'
import { DurableObject } from 'cloudflare:workers'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { release, settle } from './apartments.ts'
import { BRANCH, connectModules, isSigned, type ModulesEnv, type PullRequest } from './github.ts'

type Modules = NonNullable<Awaited<ReturnType<typeof connectModules>>>

/** What players get of a module: the version of its folder in Git, which is missing when it was published otherwise, how often it was published, the last commit with a version that was refused, and where a room stands. */
type Published = { tree?: string; revision?: number; refused?: string; place?: Place }

/** Before the key of a module: the names of all its files in the bucket. */
const FILES = 'files:'

/** Gives players exactly the rooms, worlds and characters on dev of the repository. There is one instance. */
export class ModulePublisher extends DurableObject<ModulesEnv> {
  /** The runtime runs one alarm at a time, and one that is set meanwhile afterwards. So no push is missed. */
  async request(): Promise<void> {
    await this.ctx.storage.setAlarm(Date.now())
  }

  async alarm(): Promise<void> {
    // GitHub does not send a lost message again, so this also looks by itself.
    let pause = 10 * 60_000
    try {
      const modules = await connectModules(this.env)
      if (modules) await this.publish(modules)
    } catch (error) {
      console.error('The modules could not be published', error)
      pause = 60_000
    }
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + pause)
  }

  private async publish(modules: Modules): Promise<void> {
    // Before dev, so that one which is merged meanwhile still counts as open.
    const open = [...(await modules.pullRequests()).values()].map(({ html_url }) => html_url)
    const commit = await modules.head(BRANCH)
    const wanted = new Map<string, { kind: Kind; id: string; sha: string }>()
    for (const kind of KINDS) {
      for (const [id, sha] of await modules.list(commit, kind)) wanted.set(entryKey(kind, id), { kind, id, sha })
    }
    // KV may answer with what it held a minute ago, so what was done here counts as well.
    const done = (await this.ctx.storage.get<Map<string, Published>>('done')) ?? new Map<string, Published>()
    const listed = await this.listed()

    const failures: unknown[] = []
    /** A module that fails must not keep the others waiting. */
    const attempt = async (step: () => Promise<void>) => {
      try {
        await step()
      } catch (error) {
        failures.push(error)
      }
    }

    const home = entryKey('world', this.env.HOME_WORLD_ID)
    // Every new player starts there, so whatever is on dev, it stays.
    if (!wanted.has(home)) console.error(`The home world ${this.env.HOME_WORLD_ID} is not in worlds/ on ${BRANCH}. Players keep the one that is published.`)
    // First, because what was taken down may be harmful.
    for (const key of new Set([...listed.keys(), ...done.keys()])) {
      if (wanted.has(key) || key === home || (!listed.has(key) && !done.get(key)?.tree)) continue
      await attempt(async () => {
        await this.env.WORLD_DATA.delete(key)
        // Engine tells by the revision whether a world changed, so one that comes back goes on counting.
        await this.ctx.storage.put('done', done.set(key, { revision: done.get(key)?.revision ?? listed.get(key)?.revision }))
      })
    }

    await attempt(() => this.clean((key) => wanted.has(key) || key === home))

    const refused: Array<[key: string, folder: string, issue: string]> = []
    const update = async (key: string, { kind, id, sha }: { kind: Kind; id: string; sha: string }) => {
      const [last, shown] = [done.get(key), listed.get(key)]
      if ((shown?.tree === sha && last?.tree === sha) || last?.refused === commit) return
      const { issues, files } = await this.read(modules, kind, id, sha)
      if (issues.length > 0) {
        refused.push([key, moduleFolder(kind, id), issues[0]])
        return
      }
      const published = { tree: sha, revision: Math.max(last?.revision ?? 0, shown?.revision ?? 0) + 1 }
      const { files: stored, entry } = await modulePublication(kind, files, published.revision)
      for (const { key: name, bytes, type, sha256 } of stored) {
        await this.env.PUBLIC_FILES.put(name, bytes, { httpMetadata: { contentType: type }, sha256 })
      }
      // Every version, because the files of the last ones are still in the bucket.
      const kept = (await this.ctx.storage.get<string[]>(FILES + key)) ?? []
      await this.ctx.storage.put(FILES + key, [...new Set([...kept, ...stored.map((file) => file.key)])])
      const place = kind === 'room' ? (JSON.parse(new TextDecoder().decode(files.get('room.json'))) as Room).place : undefined
      await this.ctx.storage.put('done', done.set(key, { ...published, place }))
      await this.env.WORLD_DATA.put(entry.key, entry.value, { metadata: published })
    }
    for (const [key, module] of wanted) await attempt(() => update(key, module))
    // Last, so that a wrong module does not keep the others waiting.
    for (const [key, folder, issue] of refused) {
      await attempt(async () => {
        await modules.refuse(commit, folder, issue)
        await this.ctx.storage.put('done', done.set(key, { ...done.get(key), refused: commit }))
      })
    }
    if (failures.length > 0) throw new AggregateError(failures, failures.join('\n'))
    // Not after a failure, because what was merged and could not be published yet would look as if nobody had it.
    await settle(this.env, [...done].flatMap(([key, { tree, place }]) => (tree && place?.type === 'apartment' ? [{ ...place, room: key.slice(entryKey('room', '').length) }] : [])), open)
  }

  /** Deletes the files of the modules that were taken down, but for those that something else uses too. */
  private async clean(isUp: (key: string) => boolean): Promise<void> {
    const records = [...await this.ctx.storage.list<string[]>({ prefix: FILES })].map(([name, files]) => ({ name, files, up: isUp(name.slice(FILES.length)) }))
    const down = records.filter(({ up }) => !up)
    if (down.length === 0) return
    const used = new Set(records.flatMap(({ up, files }) => (up ? files : [])))
    // Worlds that somebody tries out, and what was published otherwise, have no record.
    const others = [...await this.keys(worldKey(TRIAL)), ...await this.listed()].map(([key]) => key)
    for (const key of others.filter((key) => !records.some(({ name }) => name === FILES + key))) {
      for (const [, file] of (await this.env.WORLD_DATA.get(key) ?? '').matchAll(/"\/r2\/(modules\/[^"]+)"/g)) used.add(file)
    }
    const unused = [...new Set(down.flatMap(({ files }) => files))].filter((file) => !used.has(file))
    // R2 takes no more at once.
    for (let at = 0; at < unused.length; at += 1000) await this.env.PUBLIC_FILES.delete(unused.slice(at, at + 1000))
    for (const { name } of down) await this.ctx.storage.delete(name)
  }

  /** What players get now, by its key. */
  private async listed(): Promise<Map<string, Published>> {
    const found = new Map<string, Published>()
    for (const kind of KINDS) {
      const [prefix, end] = entryKey(kind, '*').split('*')
      for (const [key, metadata] of await this.keys(prefix)) if (key.endsWith(end)) found.set(key, metadata)
    }
    return found
  }

  private async keys(prefix: string): Promise<Array<[string, Published]>> {
    const found: Array<[string, Published]> = []
    let cursor: string | undefined
    do {
      const page: KVNamespaceListResult<Published> = await this.env.WORLD_DATA.list({ prefix, cursor })
      found.push(...page.keys.map(({ name, metadata }): [string, Published] => [name, metadata ?? {}]))
      cursor = page.list_complete ? undefined : page.cursor
    } while (cursor)
    return found
  }

  private async read(modules: Modules, kind: Kind, id: string, sha: string): Promise<{ issues: string[]; files: Files }> {
    const entries = await modules.files(sha)
    const wrong = entries.find(({ mode }) => mode !== '100644')
    const issues = wrong ? [`${wrong.path}: is not an ordinary file`] : folderIssues(kind, new Map(entries.map(({ path, size }) => [path, size!])))
    if (issues.length > 0) return { issues, files: new Map() }
    const files = new Map(await Promise.all(entries.map(async (entry) => [entry.path, await modules.file(entry.sha)] as const)))
    return { issues: moduleIssues(kind, id, files), files }
  }
}

/** Where GitHub tells of every push and of every change of a pull request. */
export const pushes = new Hono<{ Bindings: ModulesEnv }>()

// GitHub sends at most 25 MB.
pushes.post('/', bodyLimit({ maxSize: 25 * 1024 * 1024 }), async (c) => {
  const secret = c.env.GITHUB_WEBHOOK_SECRET
  const body = await c.req.arrayBuffer()
  if (!secret || !(await isSigned(secret, c.req.header('X-Hub-Signature-256'), body))) return c.json({ error: 'Not signed by GitHub' }, 401)
  const event = c.req.header('X-GitHub-Event')
  const { ref, action, pull_request } = JSON.parse(new TextDecoder().decode(body)) as { ref?: string; action?: string; pull_request: PullRequest }
  if (event === 'push' && ref === `refs/heads/${BRANCH}`) await c.env.MODULE_PUBLISHER.getByName('modules').request()
  if (event === 'pull_request' && action === 'closed') {
    await c.env.CONTENT_DB.prepare('UPDATE module_drafts SET state = ?2 WHERE pull_request = ?1').bind(pull_request.html_url, pull_request.merged ? 'live' : 'declined').run()
    // After a merge the publisher finds the room on dev.
    if (!pull_request.merged) await release(c.env, pull_request.html_url)
    await (await connectModules(c.env))?.clean(pull_request)
  }
  return c.body(null, 202)
})
