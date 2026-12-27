import release from './release.json' with { type: 'json' }
import { authorized, session, type Env } from './session.ts'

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
      'Content-Security-Policy': `frame-ancestors ${env.WEB_ORIGIN}`,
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
      return new Response(head ? null : JSON.stringify({ origins: [env.WEB_ORIGIN] }), { headers })
    }
    const key = `${release.version}/${path}`
    headers.set('Vary', 'Accept-Encoding')
    // The browser may keep a file but asks here before each use, so the login check always runs and a release replaces every file.
    const cacheable = (etag: string) => {
      headers.set('Cache-Control', 'private, no-cache')
      headers.set('ETag', etag)
    }
    const kept = (etag: string) => !!request.headers.get('If-None-Match')?.split(',').some((tag) => tag.trim().replace(/^W\//, '') === etag)
    const canCompress = !request.headers.has('Range') && /(?:^|,)\s*br\s*(?:,|$)/i.test(request.headers.get('Accept-Encoding') || '')
    if (canCompress) {
      const etag = `"${release.version}-br"`
      const unchanged = kept(etag)
      const compressed = head || unchanged ? await env.SCENE.head(`${key}.br`) : await env.SCENE.get(`${key}.br`)
      if (compressed) {
        cacheable(etag)
        if (unchanged) return new Response(null, { status: 304, headers })
        headers.set('Content-Encoding', 'br')
        headers.set('Content-Length', String(compressed.size))
        return new Response(head ? null : (compressed as R2ObjectBody).body, { headers, encodeBody: 'manual' })
      }
    }
    const meta = await env.SCENE.head(key)
    if (!meta) return new Response(null, { status: 404, headers })
    const etag = `"${release.version}"`
    if (kept(etag)) {
      cacheable(etag)
      return new Response(null, { status: 304, headers })
    }
    headers.set('Accept-Ranges', 'bytes')
    // A browser that continues a partial copy of another release has to get the whole file.
    const range = !head && (request.headers.get('If-Range') ?? etag) === etag && request.headers.get('Range')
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
    cacheable(etag)
    const length = end - start + 1
    headers.set('Content-Length', String(length))
    if (head) return new Response(null, { headers })
    const object = await env.SCENE.get(key, parts ? { range: { offset: start, length } } : {})
    if (!object) return new Response(null, { status: 404 })
    return new Response(object.body, { status: parts ? 206 : 200, headers })
  },
}
