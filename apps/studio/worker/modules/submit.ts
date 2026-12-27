import type { WorldSource } from '@anify/module-contract/check'
import { entryKey, moduleFolder, moduleIssues, written, type Files, type Kind } from '@anify/module-contract/modules'
import { draftLink } from './draft.ts'
import { connectModules, type Module, type ModulesEnv } from './github.ts'
import { answered, failed, LICENCE, type ToolResult } from './tools.ts'

const MAX_OPEN = 3

/** Offers a draft to the repository. Players get the room when somebody merges it. */
export async function submit(env: ModulesEnv, uid: string, draft: string, licence: unknown): Promise<ToolResult> {
  if (licence !== LICENCE) return failed(`Tell the user that the room, its texts and the author's name become public under CC BY 4.0. If they agree, call submit with licence "${LICENCE}".`)
  const stub = env.MODULE_DRAFT.getByName(draft)
  if (!(await stub.isOwnedBy(uid))) return failed('There is no such draft in this account. Call open.')
  const saved = await stub.read()
  if (!saved) return failed('This draft is still empty. Build the room with run first.')
  const { room, model, cover } = saved
  if (!cover) return failed('preview.jpg is missing. Take a photo of the room with look({ from, to, cover: true }) first.')
  const module: Module = { kind: 'room', id: room.id, files: new Map([['room.json', written(room)], ['room.glb', model], ['preview.jpg', cover]]) }
  const { kind, id, files } = module
  const issues = moduleIssues(kind, id, files)
  if (issues.length > 0) return failed(`The ${kind} cannot be submitted yet:\n${issues.join('\n')}`)

  // A published module without an owner did not come from here.
  const isForeign = async () => await ownerOf(env, kind, id) === null && await env.WORLD_DATA.get(entryKey(kind, id)) !== null
  const result = await isForeign() ? taken(kind, id) : await offer(env, uid, module)
  if (!result) {
    const links = [...files.keys()].map((name) => `${draftLink(env, draft)}/${name}`)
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

/** Opens a pull request for a checked module, or renews the open one. Its address is null when dev has exactly this module, and all is null where no repository is set up. */
export async function offer(env: ModulesEnv, uid: string, module: Module): Promise<{ refused: string } | { pullRequest: string | null } | null> {
  const { kind, id } = module
  const modules = await connectModules(env)
  if (!modules) return null
  const owner = await ownerOf(env, kind, id)
  if (owner !== null && owner !== uid) return taken(kind, id)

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
  for (const address of new Set(JSON.stringify(source).match(/(?<=")\/r2\/modules\/worlds\/[0-9a-f]{64}\.(?:jpg|webp)(?=")/g))) {
    const stored = await env.PUBLIC_FILES.get(address.slice('/r2/'.length))
    if (!stored) continue
    const [, name, ending] = /(\w{16})\w*\.(\w+)$/.exec(address)!
    paths.set(address, `pictures/${name}.${ending}`)
    pictures.set(paths.get(address)!, new Uint8Array(await stored.arrayBuffer()))
  }
  const world: unknown = JSON.parse(JSON.stringify(source), (_, value: unknown) => (typeof value === 'string' ? paths.get(value) ?? value : value))
  return new Map([['world.json', written(world)], ...pictures])
}
