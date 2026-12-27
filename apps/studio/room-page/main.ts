// The page on the phone of the user: a live room that the AI changes through the Worker, which passes its code on.
import { checkRoom, MAX_MODEL_BYTES } from '@anify/module-contract/check'
import type { DraftRoom } from '@anify/module-contract/room'
import { around, emptyScene, load, prepare, save } from './model.ts'
import { run } from './run.ts'
import { draw, photograph, show, type View } from './stage.ts'

const MAX_PICTURES = 4
const chinese = navigator.language.startsWith('zh')
const TEXTS = {
  connecting: ['正在连接', 'Connecting'],
  waiting: ['已连接，等 AI 动手', 'Connected, waiting for the AI'],
  working: ['AI 正在改', 'The AI is making a change'],
  changed: ['已更新', 'Updated'],
  wrong: ['AI 写错了一处，正在改', 'The AI made a mistake and is fixing it'],
  offline: ['断开，正在重连', 'Disconnected, connecting again'],
  visit: ['进公寓试玩', 'Try it in the apartment'],
}
const text = (name: keyof typeof TEXTS) => TEXTS[name][chinese ? 0 : 1]

const address = location.origin + location.pathname
const status = document.querySelector<HTMLElement>('#status')!
const visit = document.querySelector<HTMLAnchorElement>('#visit')!
const say = (name: keyof typeof TEXTS) => (status.textContent = text(name))
document.documentElement.lang = chinese ? 'zh' : 'en'
visit.textContent = text('visit')
visit.href = `${import.meta.env.VITE_WEB_ORIGIN}/explore?room=${address.split('/').pop()}`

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

/** Brings back the draft. A new one has no files yet. */
async function restore() {
  const response = await fetch(`${address}/room.json`)
  if (response.status === 404) return
  const { model, preview: _, ...saved } = await response.json()
  scene = await load(await (await fetch(model)).arrayBuffer())
  room = saved
  show(scene)
  visit.hidden = false
}

const bytesOf = (base64: string) => Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0))

/** Saves the room and says what submit would refuse. */
async function keep(): Promise<string[]> {
  const issues: string[] = []
  const unsaved = (reason: string) => issues.push(`This state was not saved, and reloading the page goes back to the last one that was: ${reason}`)
  try {
    const model = await save(scene)
    issues.push(...checkRoom(JSON.parse(JSON.stringify(room)), model))
    if (issues.length === 0) issues.push(...around(scene, room))
    if (model.length > MAX_MODEL_BYTES) {
      unsaved('room.glb is too large')
      return issues
    }
    const form = new FormData()
    form.set('room', JSON.stringify(room))
    form.set('model', new Blob([model]))
    if (cover) form.set('cover', new Blob([bytesOf(cover)]))
    const response = await fetch(`${address}/draft`, { method: 'PUT', body: form })
    if (response.ok) {
      cover = undefined
      visit.hidden = false
    } else unsaved(await response.text())
  } catch (error) {
    unsaved(String(error))
  }
  return issues
}

async function work({ job, code }: { job: string; code: string }) {
  say('working')
  // Lets the phone show that before the code keeps it busy.
  await new Promise((resolve) => setTimeout(resolve, 50))
  const pictures: string[] = []
  const issues = new Set<string>()
  const complete = () => prepare(scene).forEach((issue) => issues.add(issue))
  const look = (view: View = {}) => {
    if (pictures.length === MAX_PICTURES) throw new Error(`look takes at most ${MAX_PICTURES} photos in one run`)
    complete()
    const picture = photograph(view)
    pictures.push(picture)
    if (view.cover) cover = picture
  }
  const result = await run(code, { scene, room, look })
  try {
    complete()
    draw()
  } catch (error) {
    issues.add(String(error))
  }
  for (const issue of await keep()) issues.add(issue)
  answer(JSON.stringify({ job, ...result, issues: [...issues], pictures }))
  say(result.error ? 'wrong' : 'changed')
}

let socket: WebSocket | undefined
/** An answer that found no connection. */
let unsent: string | undefined

function answer(message: string) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(message)
  else unsent = message
}

/** Everything that touches the room, one after the other. */
let queue = Promise.resolve()
function inTurn(task: () => Promise<void>): Promise<void> {
  const result = queue.then(task)
  queue = result.catch(() => undefined)
  return result
}

let attempt = 0
async function connect() {
  const mine = ++attempt
  const again = () => {
    if (mine !== attempt) return
    say('offline')
    setTimeout(() => mine === attempt && connect(), 1000)
  }
  socket?.close()
  try {
    // Another page may have changed the draft meanwhile.
    await inTurn(restore)
  } catch {
    return again()
  }
  if (mine !== attempt) return
  const next = new WebSocket(`${address.replace(/^http/, 'ws')}/socket`)
  socket = next
  next.onclose = again
  next.onmessage = ({ data }) => inTurn(() => work(JSON.parse(data)))
  next.onopen = () => {
    say('waiting')
    if (unsent) next.send(unsent)
    unsent = undefined
  }
}

// A phone cuts the connection of a page in the background, often without telling the page.
addEventListener('visibilitychange', () => {
  if (!document.hidden) connect()
})
say('connecting')
show(scene)
connect()
