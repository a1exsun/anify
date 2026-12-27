// What the pages of rooms and worlds have in common: they run the code of the AI that the Worker passes on, save the draft and connect again.
import { run } from './run.ts'

const MAX_PICTURES = 4
export const chinese = navigator.language.startsWith('zh')
const TEXTS = {
  connecting: ['正在连接', 'Connecting'],
  waiting: ['已连接，等 AI 动手', 'Connected, waiting for the AI'],
  working: ['AI 正在改', 'The AI is making a change'],
  changed: ['已更新', 'Updated'],
  wrong: ['AI 写错了一处，正在改', 'The AI made a mistake and is fixing it'],
  offline: ['断开，正在重连', 'Disconnected, connecting again'],
}

export const address = location.origin + location.pathname
/** Opens the game with this draft. */
export const visit = document.querySelector<HTMLAnchorElement>('#visit')!
const status = document.querySelector<HTMLElement>('#status')!
const say = (name: keyof typeof TEXTS) => (status.textContent = TEXTS[name][chinese ? 0 : 1])

interface Page {
  /** Brings back the draft. A new one has no files yet. */
  restore: () => Promise<void>
  /** What the code of the AI can use besides three.js. */
  scope: () => Record<string, unknown>
  /** Shows and saves what the code left behind, and says what submit would refuse. `error` is what ended the code early. */
  finish: (error?: string) => Promise<string[]>
}

let pictures: string[] = []
/** Keeps a place for a picture that the AI will see, as the base64 of a JPEG file. */
export function reserve(): (picture: string) => void {
  if (pictures.length === MAX_PICTURES) throw new Error(`look takes at most ${MAX_PICTURES} pictures in one run`)
  const mine = pictures
  const at = mine.push('') - 1
  return (picture) => (mine[at] = picture)
}

export const unsaved = (reason: string) => `This state was not saved, and reloading the page goes back to the last one that was: ${reason}`

let socket: WebSocket | undefined
/** An answer that found no connection. */
let unsent: string | undefined

function answer(message: string) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(message)
  else unsent = message
}

/** Everything that touches the draft, one after the other. */
let queue = Promise.resolve()
export function inTurn(task: () => Promise<void>): Promise<void> {
  const result = queue.then(task)
  queue = result.catch(() => undefined)
  return result
}

export function start({ restore, scope, finish }: Page) {
  async function work({ job, code }: { job: string; code: string }) {
    say('working')
    // Lets the phone show that before the code keeps it busy.
    await new Promise((resolve) => setTimeout(resolve, 50))
    pictures = []
    const result = await run(code, scope())
    const issues = [...new Set(await finish(result.error))]
    answer(JSON.stringify({ job, ...result, issues, pictures: pictures.filter(Boolean) }))
    say(result.error ? 'wrong' : 'changed')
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
  document.querySelector('#note')!.textContent = chinese
    ? `这个链接能改内容。给朋友看请复制“${visit.textContent}”的链接`
    : `Anyone with this link can change everything. To show friends, copy the link of “${visit.textContent}”.`
  document.documentElement.lang = chinese ? 'zh' : 'en'
  say('connecting')
  connect()
}
