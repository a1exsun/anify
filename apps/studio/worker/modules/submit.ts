import type { WorldSource } from '@anify/module-contract/check'
import { entryKey, moduleFolder, moduleIssues, written, type Files, type Kind } from '@anify/module-contract/modules'
import { MAX_PICTURES } from '@anify/module-contract/publish-world'
import { claim, giveUp, keep } from './apartments.ts'
import { NO_PORTRAIT, placeOf } from './draft.ts'
import { BRANCH, connectModules, type Module, type ModulesEnv } from './github.ts'

const MAX_OPEN = 3
/** Every one takes about a dozen requests of the 5000 that GitHub allows all accounts together in an hour. */
const MAX_PER_HOUR = 10

/** Why something was not submitted: a code for a page, and the text for an AI. */
type Refused = {
  refused: { code: 'busy' | 'id_taken' | 'issues' | 'no_repository' | 'not_found' | 'place' | 'stale' | 'too_many_open' | 'unit_taken'; text: string; issues?: string[]; pullRequests?: string[] }
}
const incomplete = (text: string, issues = [text]): Refused => ({ refused: { code: 'issues', text, issues } })

/** Offers a draft to the repository, after its owner agreed to the licence. Players get it when somebody merges it. A player in the game names the author only now, and the version that they agreed to publish. */
export async function submit(env: ModulesEnv, uid: string, draft: string, inGame?: { author: string; version: number }): Promise<Refused | { state: 'live' | 'submitted'; pullRequest: string | null }> {
  const stub = env.MODULE_DRAFT.getByName(draft)
  if (!(await stub.isOwnedBy(uid))) return { refused: { code: 'not_found', text: 'There is no such draft in this account. Call open.' } }
  const module = await stub.files()
  if (!module) return incomplete('This draft is still empty. Fill it with run first.')
  const { version, kind, id, files } = module
  if (inGame && inGame.version !== version) return { refused: { code: 'stale', text: 'The draft changed meanwhile, so nothing was submitted.' } }
  if (kind === 'room' && !files.has('preview.jpg')) return incomplete('preview.jpg is missing. Take a photo of the room with look({ from, to, cover: true }) first.')
  if (kind === 'character' && !files.has('portrait.webp')) return incomplete(NO_PORTRAIT)
  const place = (kind === 'room' && await placeOf(env, draft)) || undefined
  if (kind === 'room' && !place) return { refused: { code: 'place', text: 'The room has no place yet. Ask the user where it stands, then call submit with place.' } }
  const name = `${kind}.json`
  const chosen = { ...(inGame && { author: inGame.author }), ...(place && { place }) }
  files.set(name, written({ ...JSON.parse(new TextDecoder().decode(files.get(name))), ...chosen }))
  const issues = moduleIssues(kind, id, files)
  if (issues.length > 0) return incomplete(`The ${kind} cannot be submitted yet:\n${issues.join('\n')}`, issues)

  const result = await offer(env, uid, { kind, id, files, place })
  if (!result) {
    const link = await stub.link()
    const links = link ? [...files.keys()].map((name) => `${link}/${name}`) : []
    return { refused: { code: 'no_repository', text: `This deployment has no repository for modules, so nothing was submitted. The ${kind} is fine.${links.length ? ` The user can download its files here:\n${links.join('\n')}` : ''}` } }
  }
  if ('refused' in result) return result
  const { pullRequest } = result
  const state = pullRequest ? 'submitted' : 'live'
  await env.CONTENT_DB.prepare('UPDATE module_drafts SET state = ?2, pull_request = ?3, submitted_version = ?4 WHERE id = ?1').bind(draft, state, pullRequest, version).run()
  return { state, pullRequest }
}

const ownerOf = (env: Env, kind: Kind, id: string) =>
  env.CONTENT_DB.prepare('SELECT owner_uid FROM module_owners WHERE kind = ?1 AND module_id = ?2').bind(kind, id).first<string>('owner_uid')
const taken = (kind: Kind, id: string): Refused => ({ refused: { code: 'id_taken', text: `The id ${id} belongs to another ${kind}. Choose a different one, then submit again.` } })

/** Opens a pull request for a checked module, or renews the open one. The ID of a draft is free text, so it may belong to somebody else: `isOwn` says that it cannot. Its address is null when dev has exactly this module, and all is null where no repository is set up. */
export async function offer(env: ModulesEnv, uid: string, module: Module, isOwn = false): Promise<Refused | { pullRequest: string | null } | null> {
  if (!env.GITHUB_APP_ID) return null
  const { meta } = await env.CONTENT_DB.prepare(
    `INSERT INTO module_submits (owner_uid) VALUES (?1) ON CONFLICT DO UPDATE SET
       count = IIF(since > unixepoch() - 3600, count + 1, 1), since = IIF(since > unixepoch() - 3600, since, unixepoch()), busy_until = excluded.busy_until
     WHERE busy_until <= unixepoch() AND (count < ?2 OR since <= unixepoch() - 3600)`
  ).bind(uid, MAX_PER_HOUR).run()
  if (!meta.changes) return { refused: { code: 'busy', text: `This account is submitting something right now, or did so ${MAX_PER_HOUR} times within an hour. Try again later.` } }
  try {
    return await propose(env, uid, module, isOwn)
  } finally {
    await env.CONTENT_DB.prepare('UPDATE module_submits SET busy_until = 0 WHERE owner_uid = ?1').bind(uid).run()
  }
}

/** One at a time for each account, or its pull requests could not be counted. */
async function propose(env: ModulesEnv, uid: string, module: Module, isOwn: boolean): ReturnType<typeof offer> {
  const { kind, id, place } = module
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
    const pullRequests = results.flatMap((own) => pulls.get(moduleFolder(own.kind, own.id))?.html_url ?? [])
    if (pullRequests.length >= MAX_OPEN) return { refused: { code: 'too_many_open', text: `This account already has ${MAX_OPEN} rooms, worlds or characters that wait for a review. Submit this one when one of them is done:\n${pullRequests.join('\n')}`, pullRequests } }
  }
  await env.CONTENT_DB.prepare('INSERT OR IGNORE INTO module_owners (kind, module_id, owner_uid) VALUES (?1, ?2, ?3)').bind(kind, id, uid).run()
  // Another account may have been faster.
  if (await ownerOf(env, kind, id) !== uid) return taken(kind, id)
  if (place?.type === 'apartment' && !(await claim(env, id, place, open?.html_url ?? null))) {
    return { refused: { code: 'unit_taken', text: `Another room has the apartment ${place.unit}. Ask the user for a different one, then call submit again with place.` } }
  }
  try {
    const pullRequest = await modules.propose(module, open)
    // Without one dev has the room just like this, and an open one still offers what it did.
    if (place && pullRequest) await keep(env, id, place, pullRequest)
    return { pullRequest }
  } catch (error) {
    // An open one may have got the new place already, so that one stays taken with the old.
    if (place) await giveUp(env, id)
    throw error
  }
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
