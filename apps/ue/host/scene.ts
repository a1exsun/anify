import release from './release.json' with { type: 'json' }
import { authorized, session, parent, type Env } from './session.ts'

const types: Record<string, string> = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8',
  wasm: 'application/wasm', json: 'application/json', png: 'image/png',
  webmanifest: 'application/manifest+json', txt: 'text/plain; charset=utf-8',
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const headers = new Headers({
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Content-Security-Policy': `frame-ancestors ${parent}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    const url = new URL(request.url)
    if (url.pathname === '/session') return session(request, env)
    if (!await authorized(request, env)) return new Response(null, { status: 401, headers })
    if (url.pathname === '/sw.js') return new Response(null, { status: 404, headers })
    const head = request.method === 'HEAD'
    if (!head && request.method !== 'GET') return new Response(null, { status: 405, headers })
    const path = url.pathname.slice(1) || 'index.html'
    if (!/^[a-zA-Z0-9._/-]+$/.test(path) || path.endsWith('.br')) return new Response(null, { status: 404, headers })
    const extension = path.split('.').pop()!
    headers.set('Content-Type', Object.hasOwn(types, extension) ? types[extension]! : 'application/octet-stream')
    if (path === 'scene-hosts.json') {
      return new Response(head ? null : JSON.stringify({ origins: [parent] }), { headers })
    }
    const key = `${release.version}/${path}`
    headers.set('Vary', 'Accept-Encoding')
    const canCompress = !request.headers.has('Range') && /(?:^|,)\s*br\s*(?:,|$)/i.test(request.headers.get('Accept-Encoding') || '')
    if (canCompress) {
      const compressed = head ? await env.SCENE.head(`${key}.br`) : await env.SCENE.get(`${key}.br`)
      if (compressed) {
        headers.set('Content-Encoding', 'br')
        headers.set('Content-Length', String(compressed.size))
        return new Response(head ? null : (compressed as R2ObjectBody).body, { headers, encodeBody: 'manual' })
      }
    }
    const meta = await env.SCENE.head(key)
    if (!meta) return new Response(null, { status: 404, headers })
    headers.set('Accept-Ranges', 'bytes')
    const range = !head && request.headers.get('Range')
    const parts = range && /^bytes=(\d*)-(\d*)$/.exec(range)
    let start = 0
    let end = meta.size - 1
    if (parts) {
      start = parts[1] ? Number(parts[1]) : Math.max(0, meta.size - Number(parts[2]))
      if (parts[1] && parts[2]) end = Math.min(end, Number(parts[2]))
      if (start > end) {
        headers.set('Content-Range', `bytes */${meta.size}`)
        return new Response(null, { status: 416, headers })
      }
      headers.set('Content-Range', `bytes ${start}-${end}/${meta.size}`)
    }
    const length = end - start + 1
    headers.set('Content-Length', String(length))
    if (head) return new Response(null, { headers })
    const object = await env.SCENE.get(key, parts ? { range: { offset: start, length } } : {})
    if (!object) return new Response(null, { status: 404 })
    return new Response(object.body, { status: parts ? 206 : 200, headers })
  },
}
