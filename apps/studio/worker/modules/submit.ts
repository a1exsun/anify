import { publicationIssues, ROOM_FILES, roomKey } from '@anify/module-contract/publish-room'
import type { Room } from '@anify/module-contract/room'
import { draftLink } from './draft.ts'
import { connectModules, type ModulesEnv } from './github.ts'
import { answered, failed, LICENCE, type ToolResult } from './tools.ts'

const MAX_OPEN = 3

/** Offers a draft to the repository. Players get the room when somebody merges it. */
export async function submit(env: ModulesEnv, uid: string, draft: string, licence: unknown): Promise<ToolResult> {
  if (licence !== LICENCE) return failed(`Tell the user that the room, its texts and the author's name become public under CC BY 4.0. If they agree, call submit with licence "${LICENCE}".`)
  const stub = env.MODULE_DRAFT.getByName(draft)
  if (!(await stub.isOwnedBy(uid))) return failed('There is no such draft in this account. Call open.')
  const saved = await stub.read()
  if (!saved) return failed('This draft is still empty. Build the room with run first.')
  const { model, cover } = saved
  if (!cover) return failed('preview.jpg is missing. Take a photo of the room with look({ from, to, cover: true }) first.')
  const issues = publicationIssues(saved.room.id, saved.room, model, cover)
  if (issues.length > 0) return failed(`The room cannot be submitted yet:\n${issues.join('\n')}`)
  const room = saved.room as Room

  const modules = await connectModules(env)
  if (!modules) {
    const files = ROOM_FILES.map((name) => `${draftLink(env, draft)}/${name}`)
    return failed(`This deployment has no repository for rooms, so nothing was submitted. The room is fine. The user can download its files here:\n${files.join('\n')}`)
  }

  const ownerOf = () => env.CONTENT_DB.prepare("SELECT owner_uid FROM module_owners WHERE kind = 'room' AND module_id = ?1").bind(room.id).first<string>('owner_uid')
  const taken = failed(`The id ${room.id} belongs to another room. Set room.id to a different one with run, then submit again.`)
  const owner = await ownerOf()
  // A published room without an owner did not come from here.
  if (owner === null ? await env.WORLD_DATA.get(roomKey(room.id)) !== null : owner !== uid) return taken

  const pulls = await modules.pullRequests()
  if (!pulls.has(room.id)) {
    const { results } = await env.CONTENT_DB.prepare("SELECT module_id FROM module_owners WHERE kind = 'room' AND owner_uid = ?1").bind(uid).all<{ module_id: string }>()
    const waiting = results.flatMap(({ module_id }) => pulls.get(module_id)?.html_url ?? [])
    if (waiting.length >= MAX_OPEN) return failed(`This account already has ${MAX_OPEN} rooms that wait for a review. Submit this one when one of them is done:\n${waiting.join('\n')}`)
  }
  await env.CONTENT_DB.prepare("INSERT OR IGNORE INTO module_owners (kind, module_id, owner_uid) VALUES ('room', ?1, ?2)").bind(room.id, uid).run()
  // Another account may have been faster.
  if (await ownerOf() !== uid) return taken

  const url = await modules.propose(room, model, cover, pulls.get(room.id))
  return url
    ? answered({ pullRequest: url, next: 'Give the user this address. The room appears in the game after a review.' })
    : answered({ next: 'Nothing was submitted, because exactly this room is already in the game.' })
}
