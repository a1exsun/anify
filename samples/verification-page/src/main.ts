import { parseVersion, sameBuild, type Version } from './version.ts'

declare const __BUILD__: Version

const element = (id: string) => document.getElementById(id)!
const status = element('status')
const retry = element('retry') as HTMLButtonElement

function show(state: 'checking' | 'ok' | 'failed', text: string) {
  status.dataset.state = state
  status.textContent = text
}

let current: AbortController | undefined

async function check() {
  current?.abort()
  const request = current = new AbortController()
  const timer = setTimeout(() => request.abort(), 8000)
  show('checking', '正在核对版本…')
  try {
    const response = await fetch('/version.json', { cache: 'no-store', signal: request.signal })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const served = parseVersion(await response.json())
    if (request !== current) return
    if (sameBuild(served, __BUILD__)) show('ok', '版本一致，页面和服务器来自同一次构建。')
    else show('failed', '版本不一致，页面可能是旧的。请刷新页面。')
  } catch {
    if (request === current) show('failed', '无法核对版本。请检查网络，然后重新核对。')
  } finally {
    clearTimeout(timer)
  }
}

function showViewport() {
  element('viewport').textContent = `${innerWidth} × ${innerHeight}，${innerHeight >= innerWidth ? '竖屏' : '横屏'}`
}

element('version').textContent = __BUILD__.version
element('commit').textContent = __BUILD__.commit === 'unknown' ? '尚无提交' : __BUILD__.commit.slice(0, 12)
element('source').textContent = __BUILD__.dirty ? '含未提交的改动' : '与提交一致'
retry.addEventListener('click', check)
retry.disabled = false
addEventListener('resize', showViewport)
showViewport()
void check()
