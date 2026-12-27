// The page of a room or a world right inside a chat, by the specification 2026-01-26 of MCP Apps. The app around it tells which draft it shows.
import { isGone } from './gone.ts'
import room from './room.html?raw'
import world from './world.html?raw'

const chinese = navigator.language.startsWith('zh')
/** Leaves room for the chat above and below on a phone. */
const HEIGHT = 520

interface Context {
  displayMode?: string
  availableDisplayModes?: string[]
  containerDimensions?: { height?: number; maxHeight?: number }
  safeAreaInsets?: { top: number; right: number; bottom: number }
}
interface Message {
  id?: number | string
  method?: string
  params?: Context & { content?: { text?: string }[] }
  result?: { hostContext?: Context; hostCapabilities?: { openLinks?: object }; mode?: string; isError?: boolean }
}

/** Written into the page by the Worker. Without it, as when somebody opens the bare file, the page shows no draft at all. */
const { studio } = document.documentElement.dataset
const context: Context = {}
let canOpenLinks = false
let begun = false

const waiting = new Map<unknown, (result: Message['result']) => void>()
const send = (message: object) => parent.postMessage({ jsonrpc: '2.0', ...message }, '*')
/** Gives nothing when the app refuses. */
const ask = (method: string, params: object) => new Promise<Message['result']>((resolve) => {
  const id = waiting.size + 1
  waiting.set(id, resolve)
  send({ id, method, params })
})

const full = Object.assign(document.createElement('button'), { type: 'button' })
full.style.cssText = 'position: fixed; padding: 8px 14px; border: 0; border-radius: 99px; background: #000b; color: #fff; font: 14px system-ui'
full.onclick = async () => adapt({ displayMode: (await ask('ui/request-display-mode', { mode: context.displayMode === 'fullscreen' ? 'inline' : 'fullscreen' }))?.mode })

/** Follows what the app says about the place of the page. */
function adapt(change: Context = {}) {
  for (const [name, value] of Object.entries(change)) if (value !== undefined) Object.assign(context, { [name]: value })
  if (!begun) return
  const { displayMode, availableDisplayModes, containerDimensions, safeAreaInsets: { top, right, bottom } = { top: 0, right: 0, bottom: 0 } } = context
  const isFull = displayMode === 'fullscreen'
  full.hidden = !availableDisplayModes?.includes(isFull ? 'inline' : 'fullscreen')
  full.textContent = isFull ? (chinese ? '退出全屏' : 'Exit full screen') : chinese ? '全屏' : 'Full screen'
  Object.assign(full.style, { top: `${top + 12}px`, right: `${right + 12}px` })
  document.querySelector('footer')!.style.bottom = `${bottom}px`
  if (!isFull && containerDimensions?.height === undefined) {
    send({ method: 'ui/notifications/size-changed', params: { height: Math.min(HEIGHT, containerDimensions?.maxHeight ?? HEIGHT) } })
  }
}

const say = (text: string) => (document.querySelector('[role=status]')!.textContent = text)

/** Turns this page into the one of the draft that `open` answered with. */
async function begin(answer = '') {
  let opened: { draft?: string; kind?: string; link?: string } = {}
  try {
    opened = JSON.parse(answer)
  } catch { /* A refusal, which the AI explains. */ }
  const { draft, kind, link } = opened
  if (!draft || !link || (kind !== 'room' && kind !== 'world') || !studio || !link.startsWith(`${studio}/`)) {
    return say(chinese ? '没有打开草稿' : 'No draft was opened')
  }
  // A chat may be read again long after its draft.
  if (await isGone(link)) {
    return say(chinese ? '这份草稿已经不在了' : 'This draft is gone')
  }
  document.documentElement.innerHTML = kind === 'room' ? room : world
  const visit = document.querySelector<HTMLAnchorElement>('#visit')!
  Object.assign(visit.dataset, { draft, address: link })
  visit.addEventListener('click', async (event) => {
    event.preventDefault()
    const answer = canOpenLinks ? await ask('ui/open-link', { url: visit.href }) : undefined
    if (answer && !answer.isError) return
    // The page may open nothing itself. The address holds only the ID, which changes nothing.
    const note = document.querySelector<HTMLElement>('#note')!
    note.textContent = `${chinese ? '请复制到浏览器打开：' : 'Copy this into your browser: '}${visit.href}`
    note.style.cssText = 'pointer-events: auto; user-select: text; -webkit-user-select: text; overflow-wrap: anywhere'
  })
  await (kind === 'room' ? import('./room.ts') : import('./world.ts'))
  document.body.append(full)
  begun = true
  adapt()
}

let received = false
addEventListener('message', ({ source, data }: MessageEvent<Message | undefined>) => {
  if (source !== parent || typeof data !== 'object') return
  const { id, method, params, result } = data
  if (method === undefined) waiting.get(id)?.(result)
  else if (id !== undefined) send(method === 'ping' || method === 'ui/resource-teardown' ? { id, result: {} } : { id, error: { code: -32601, message: `method not found: ${method}` } })
  else if (method === 'ui/notifications/host-context-changed') adapt(params)
  else if ((method === 'ui/notifications/tool-cancelled' || method === 'ui/notifications/tool-result') && !received) {
    // Only the first one counts, because the page is live after it.
    received = true
    void begin(params?.content?.[0]?.text)
  }
})

say(chinese ? '正在打开' : 'Opening')
void ask('ui/initialize', {
  protocolVersion: '2026-01-26',
  appInfo: { name: 'anify-studio', version: '1.0.0' },
  appCapabilities: { availableDisplayModes: ['inline', 'fullscreen'] },
}).then((result) => {
  canOpenLinks = Boolean(result?.hostCapabilities?.openLinks)
  adapt(result?.hostContext)
  send({ method: 'ui/notifications/initialized', params: {} })
})
