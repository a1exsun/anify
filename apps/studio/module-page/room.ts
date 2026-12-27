// The page of a room on the phone of the user.
import { checkRoom, MAX_MODEL_BYTES } from '@anify/module-contract/check'
import type { DraftRoom } from '@anify/module-contract/room'
import { address, chinese, inWeb, reserve, start, store, unsaved, visit } from './live.ts'
import { around, emptyScene, load, prepare, save } from './model.ts'
import { draw, photograph, show, type View } from './stage.ts'

let scene = emptyScene()
let room: DraftRoom = {
  schemaVersion: 1,
  id: 'my-room',
  name: { zh: '', en: '' },
  description: { zh: '', en: '' },
  author: '',
  spawn: { position: [0, 0, 0], yaw: 0 },
}
/** Taken for the game, but not saved yet. */
let cover: string | undefined
let hasCover = false

async function restore(): Promise<number> {
  const response = await fetch(`${address}/room.json`)
  if (response.status === 404) return 0
  const { model, preview, version, ...saved } = await response.json()
  scene = await load(await (await fetch(model)).arrayBuffer())
  room = saved
  hasCover = preview !== null
  // It showed what is gone now.
  cover = undefined
  show(scene)
  visit.hidden = false
  return version
}

const bytesOf = (base64: string) => Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0))

/** The file of the room, and what submit would refuse. */
async function examine() {
  const model = await save(scene)
  // In Web the player gives the name of the author with the submission.
  const issues = checkRoom(JSON.parse(JSON.stringify({ ...room, ...(inWeb && { author: room.author || '-' }) })), model)
  if (issues.length === 0) issues.push(...around(scene, room))
  // Whoever submits in Web is no AI that could still take it.
  if (inWeb && !cover && !hasCover) issues.push('preview.jpg is missing. Take a photo of the room with look({ from, to, cover: true })')
  return { model, issues }
}

/** Saves the room and says what submit would refuse. */
async function keep(): Promise<string[]> {
  const issues: string[] = []
  try {
    const { model, issues: found } = await examine()
    issues.push(...found)
    if (model.length > MAX_MODEL_BYTES) {
      issues.push(unsaved('room.glb is too large'))
      return issues
    }
    const form = new FormData()
    form.set('room', JSON.stringify(room))
    form.set('model', new Blob([model]))
    if (cover) form.set('cover', new Blob([bytesOf(cover)]))
    await store(form)
    hasCover ||= cover !== undefined
    cover = undefined
    visit.hidden = false
  } catch (error) {
    issues.push(unsaved(String(error)))
  }
  return issues
}

const found = new Set<string>()
const complete = () => prepare(scene).forEach((issue) => found.add(issue))

function look(view: View = {}) {
  const take = reserve()
  complete()
  const picture = photograph(view)
  take(picture)
  if (view.cover) cover = picture
}

visit.textContent = chinese ? '进公寓试玩' : 'Try it in the apartment'
visit.href = `${import.meta.env.VITE_WEB_ORIGIN}/explore?room=${visit.dataset.draft}`
show(scene)
start({
  restore,
  scope: () => {
    found.clear()
    return { scene, room, look }
  },
  async finish() {
    try {
      complete()
      draw()
    } catch (error) {
      found.add(String(error))
    }
    return [...found, ...await keep()]
  },
  check: async () => (await examine()).issues,
})
