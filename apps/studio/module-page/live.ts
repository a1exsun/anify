// What the pages of rooms and worlds have in common: they run the code of the AI that the Worker passes on, save the draft and connect again.
import { isGone } from './gone.ts'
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
  elsewhere: ['已在另一个页面打开，这里不再更新', 'Open on another page now, so this one stands still'],
  gone: ['这份草稿已经不在了', 'This draft is gone'],
}

/** Opens the game with this draft. */
export const visit = document.querySelector<HTMLAnchorElement>('#visit')!
const { address: inChat } = visit.dataset
const WEB = import.meta.env.VITE_WEB_ORIGIN
/** Whether Web shows the draft in its own page and passes on the code itself. Nobody else may frame the page. */
export const inWeb = !inChat && parent !== window
/** Where the draft is, with its key. A page inside a chat has no address of its own, so chat.ts brings it. */
export const address = inChat ?? location.origin + location.pathname
const status = document.querySelector<HTMLElement>('#status')!
/** Shown while another page has the draft. */
const back = document.querySelector<HTMLButtonElement>('#back')!
const say = (name: keyof typeof TEXTS) => (status.textContent = TEXTS[name][chinese ? 0 : 1])

interface Page {
  /** Brings back the draft and says which version it is. A new one has no files yet and is 0. */
  restore: () => Promise<number>
  /** What the code of the AI can use besides three.js. */
  scope: () => Record<string, unknown>
  /** Shows and saves what the code left behind, and says what submit would refuse. `error` is what ended the code early. */
  finish: (error?: string) => Promise<string[]>
  /** The same about the draft as it is, without a run. Only a page that Web can show needs it. */
  check?: () => Promise<string[]>
  /** Takes the photos that the player chose in Web. */
  photos?: (files: unknown) => Promise<{ paths: string[] } | { error: string }>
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

/** The version of the draft that this page shows. */
let version = 0
/** Another page changed the draft, so the last change here was refused. */
let stale = false
/** Sends the files of the draft, which Studio refuses when another page changed it meanwhile. Throws why they were not saved. */
export async function store<Saved>(form: FormData): Promise<Saved> {
  form.set('version', String(version))
  const response = await fetch(`${address}/draft`, { method: 'PUT', body: form })
  stale = response.status === 409
  if (!response.ok) throw new Error(await response.text())
  const saved = await response.json()
  version = saved.version
  return saved
}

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

/** Returns what brings back the draft once more. Call it only in turn. */
export function start({ restore, scope, finish, check, photos }: Page): () => Promise<void> {
  const read = async () => {
    version = await restore()
  }

  async function perform(code: string) {
    say('working')
    // Lets the phone show that before the code keeps it busy.
    await new Promise((resolve) => setTimeout(resolve, 50))
    pictures = []
    const result = await run(code, scope())
    const issues = [...new Set(await finish(result.error))]
    say(result.error ? 'wrong' : 'changed')
    return { ...result, issues, pictures: pictures.filter(Boolean) }
  }

  async function work({ job, code, version: wanted }: { job: string; code: string; version: number }) {
    if (wanted !== version) {
      try {
        await read()
      } catch (error) {
        say('waiting')
        const reason = `Another page changed the draft, and this one could not read it, so the code did not run. Send it again. ${error}`
        return answer(JSON.stringify({ job, error: reason, logs: [], ms: 0, issues: [], pictures }))
      }
    }
    answer(JSON.stringify({ job, ...await perform(code) }))
  }

  /** Takes the code from the page of Web around this one, instead of from a WebSocket. */
  function serveWeb(check: () => Promise<string[]>) {
    // The page shows the button that tries the draft out only while that works.
    const tell = (message: object) => parent.postMessage({ ...message, trial: !visit.hidden }, WEB)
    const ready = async () => {
      await read()
      const issues = await check()
      tell({ type: 'anify.draft.ready', version, issues })
      return issues
    }
    const open = () => {
      inTurn(async () => void await ready()).catch(async () => {
        if (!(await isGone(address))) setTimeout(open, 1000)
      })
    }
    addEventListener('message', ({ source, origin, data }) => {
      if (source !== parent || origin !== WEB) return
      if (data?.type === 'anify.draft.photos' && photos) {
        void inTurn(async () => tell({ type: 'anify.draft.added', id: data.id, ...await photos(data.files), issues: await check() }))
      }
      if (data?.type !== 'anify.draft.run') return
      void inTurn(async () => {
        stale = false
        const result = await perform(String(data.code))
        if (stale) {
          const issues = await ready().catch(() => (open(), []))
          Object.assign(result, { error: 'Another page changed the draft meanwhile, so nothing of this run was kept. The draft is now as that page left it. Look at it and send the code again', issues, pictures: [] })
        }
        tell({ type: 'anify.draft.result', id: data.id, ...result })
      })
    })
    document.querySelector('footer')!.hidden = true
    open()
  }

  if (inWeb && check) {
    document.documentElement.lang = chinese ? 'zh' : 'en'
    serveWeb(check)
    return read
  }

  let attempt = 0
  async function connect() {
    const mine = ++attempt
    const again = () => {
      if (mine !== attempt) return
      say('offline')
      setTimeout(async () => {
        const gone = await isGone(address)
        if (mine !== attempt) return
        if (gone) say('gone')
        else connect()
      }, 1000)
    }
    socket?.close()
    socket = undefined
    try {
      // Another page may have changed the draft meanwhile.
      await inTurn(read)
    } catch {
      return again()
    }
    if (mine !== attempt) return
    const next = new WebSocket(`${address.replace(/^http/, 'ws')}/socket`)
    socket = next
    next.onclose = again
    next.onmessage = ({ data }) => inTurn(async () => {
      const message = JSON.parse(data)
      if (!message.replaced) return work(message)
      // Only the last page gets the runs. One that connected again itself is no other page.
      if (next !== socket) return
      attempt += 1
      next.close()
      back.hidden = false
      say('elsewhere')
    })
    next.onopen = () => {
      say('waiting')
      if (unsent) next.send(unsent)
      unsent = undefined
    }
  }

  // A phone cuts the connection of a page in the background, often without telling the page.
  addEventListener('visibilitychange', () => {
    if (!document.hidden && back.hidden) connect()
  })
  back.textContent = chinese ? '在这里继续' : 'Continue here'
  back.onclick = () => {
    back.hidden = true
    say('connecting')
    connect()
  }
  document.querySelector('#note')!.textContent = chinese
    ? `${inChat ? '聊天里的' : '这个'}链接能改内容。给朋友看请复制“${visit.textContent}”的链接`
    : `Anyone with ${inChat ? 'the link in the chat' : 'this link'} can change everything. To show friends, copy the link of “${visit.textContent}”.`
  document.documentElement.lang = chinese ? 'zh' : 'en'
  say('connecting')
  connect()
  return read
}
