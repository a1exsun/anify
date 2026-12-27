import type { WorldSource } from '@anify/module-contract/check'
import { entryKey, moduleFolder, moduleIssues, written, type Files, type Kind } from '@anify/module-contract/modules'
import { MAX_PICTURES } from '@anify/module-contract/publish-world'
import { BRANCH, connectModules, type Module, type ModulesEnv } from './github.ts'
import { answered, failed, LICENCE, type ToolResult } from './tools.ts'

const MAX_OPEN = 3
/** Every one takes about a dozen requests of the 5000 that GitHub allows all accounts together in an hour. */
const MAX_PER_HOUR = 10

/** Offers a draft to the repository. Players get it when somebody merges it. */
export async function submit(env: ModulesEnv, uid: string, draft: string, licence: unknown): Promise<ToolResult> {
  if (licence !== LICENCE) return failed(`Tell the user that everything in the draft becomes public under CC BY 4.0, also the name of the author. If they agree, call submit with licence "${LICENCE}".`)
  const stub = env.MODULE_DRAFT.getByName(draft)
  if (!(await stub.isOwnedBy(uid))) return failed('There is no such draft in this account. Call open.')
  const module = await stub.files()
  if (!module) return failed('This draft is still empty. Fill it with run first.')
  const { kind, id, files } = module
  if (kind === 'room' && !files.has('preview.jpg')) return failed('preview.jpg is missing. Take a photo of the room with look({ from, to, cover: true }) first.')
  const issues = moduleIssues(kind, id, files)
  if (issues.length > 0) return failed(`The ${kind} cannot be submitted yet:\n${issues.join('\n')}`)

  const result = await offer(env, uid, module)
  if (!result) {
    const link = await stub.link()
    const links = [...files.keys()].map((name) => `${link}/${name}`)
    return failed(`This deployment has no repository for modules, so nothing was submitted. The ${kind} is fine. The user can download its files here:\n${links.join('\n')}`)
  }
  if ('refused' in result) return failed(result.refused)
  return result.pullRequest
    ? answered({ pullRequest: result.pullRequest, next: `Give the user this address. The ${kind} appears in the game after a review.` })
    : answered({ next: `Nothing was submitted, because exactly this ${kind} is already in the game.` })
}

const ownerOf = (env: Env, kind: Kind, id: string) =>
  env.CONTENT_DB.prepare('SELECT owner_uid FROM module_owners WHERE kind = ?1 AND module_id = ?2').bind(kind, id).first<string>('owner_uid')
const taken = (kind: Kind, id: string) => ({ refused: `The id ${id} belongs to another ${kind}. Choose a different one, then submit again.` })

/** Opens a pull request for a checked module, or renews the open one. The ID of a draft is free text, so it may belong to somebody else: `isOwn` says that it cannot. Its address is null when dev has exactly this module, and all is null where no repository is set up. */
export async function offer(env: ModulesEnv, uid: string, module: Module, isOwn = false): Promise<{ refused: string } | { pullRequest: string | null } | null> {
  if (!env.GITHUB_APP_ID) return null
  const { meta } = await env.CONTENT_DB.prepare(
    `INSERT INTO module_submits (owner_uid) VALUES (?1) ON CONFLICT DO UPDATE SET
       count = IIF(since > unixepoch() - 3600, count + 1, 1), since = IIF(since > unixepoch() - 3600, since, unixepoch()), busy_until = excluded.busy_until
     WHERE busy_until <= unixepoch() AND (count < ?2 OR since <= unixepoch() - 3600)`
  ).bind(uid, MAX_PER_HOUR).run()
  if (!meta.changes) return { refused: `This account is submitting something right now, or did so ${MAX_PER_HOUR} times within an hour. Try again later.` }
  try {
    return await propose(env, uid, module, isOwn)
  } finally {
    await env.CONTENT_DB.prepare('UPDATE module_submits SET busy_until = 0 WHERE owner_uid = ?1').bind(uid).run()
  }
}

/** One at a time for each account, or its pull requests could not be counted. */
async function propose(env: ModulesEnv, uid: string, module: Module, isOwn: boolean): ReturnType<typeof offer> {
  const { kind, id } = module
  const modules = await connectModules(env)
  if (!modules) return null
  const owner = await ownerOf(env, kind, id)
  if (owner !== null && owner !== uid) return taken(kind, id)
  // A published or merged module without an owner did not come from here.
  const isForeign = async () => await env.WORLD_DATA.get(entryKey(kind, id)) !== null || (await modules.list(await modules.head(BRANCH), kind)).has(id)
  if (owner === null && !isOwn && await isForeign()) return taken(kind, id)

  const pulls = await modules.pullRequests()
  const open = pulls.get(moduleFolder(kind, id))
  if (!open) {
    const { results } = await env.CONTENT_DB.prepare('SELECT kind, module_id AS id FROM module_owners WHERE owner_uid = ?1').bind(uid).all<{ kind: Kind; id: string }>()
    const waiting = results.flatMap((own) => pulls.get(moduleFolder(own.kind, own.id))?.html_url ?? [])
    if (waiting.length >= MAX_OPEN) return { refused: `This account already has ${MAX_OPEN} rooms or worlds that wait for a review. Submit this one when one of them is done:\n${waiting.join('\n')}` }
  }
  await env.CONTENT_DB.prepare('INSERT OR IGNORE INTO module_owners (kind, module_id, owner_uid) VALUES (?1, ?2, ?3)').bind(kind, id, uid).run()
  // Another account may have been faster.
  if (await ownerOf(env, kind, id) !== uid) return taken(kind, id)
  return { pullRequest: await modules.propose(module, open) }
}

/** The files of a world from the editor. One that was published names its own pictures by their addresses in the bucket, so they come back from there. */
export async function worldFiles(env: Env, source: WorldSource): Promise<Files> {
  const pictures = new Map<string, Uint8Array<ArrayBuffer>>()
  const paths = new Map<string, string>()
  // More are refused anyway.
  for (const address of [...new Set(JSON.stringify(source).match(/(?<=")\/r2\/modules\/worlds\/[0-9a-f]{64}\.(?:jpg|webp)(?=")/g))].slice(0, MAX_PICTURES + 1)) {
    const [, name, ending] = /(\w{16})\w*\.(\w+)$/.exec(address)!
    paths.set(address, `pictures/${name}.${ending}`)
    const stored = await env.PUBLIC_FILES.get(address.slice('/r2/'.length))
    // It went when the world was taken down. The check names the missing picture.
    if (!stored) continue
    pictures.set(paths.get(address)!, new Uint8Array(await stored.arrayBuffer()))
  }
  const world: unknown = JSON.parse(JSON.stringify(source), (_, value: unknown) => (typeof value === 'string' ? paths.get(value) ?? value : value))
  return new Map([['world.json', written(world)], ...pictures])
}
