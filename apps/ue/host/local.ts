// The scene on this machine: the deployed Worker in front of a folder instead of R2. Only tools/local/workers/ue.ts starts it.
import release from './release.json' with { type: 'json' }
import scene from './scene.ts'
import type { Env } from './session.ts'

interface LocalEnv extends Env { FOLDER: Fetcher; FRAMES: string }

export default {
  async fetch(request: Request, env: LocalEnv): Promise<Response> {
    const read = (key: string, init?: RequestInit) => env.FOLDER.fetch(`http://folder/${key.slice(release.version.length + 1)}`, init)
    const SCENE = {
      async head(key: string) {
        const file = await read(key, { method: 'HEAD' })
        return file.ok ? { size: Number(file.headers.get('Content-Length')) } : null
      },
      async get(key: string, { range }: { range?: { offset: number; length: number } } = {}) {
        const file = await read(key, range && { headers: { Range: `bytes=${range.offset}-${range.offset + range.length - 1}` } })
        return file.ok ? { size: Number(file.headers.get('Content-Length')), body: file.body } : null
      },
    } as unknown as R2Bucket

    const { pathname, port } = new URL(request.url)
    const page = pathname === '/' || pathname === '/index.html'
    const headers = new Headers(request.headers)
    // Safari keeps no Secure cookie of http://localhost, and all ports of localhost share their cookies.
    const cookie = `UE-${port}=`
    headers.set('Cookie', (headers.get('Cookie') ?? '').replace(cookie, '__Host-UE='))
    if (page) for (const name of ['Accept-Encoding', 'If-None-Match', 'Range']) headers.delete(name)

    const answer = await scene.fetch(new Request(request, { headers }), { ...env, SCENE })
    const session = answer.headers.get('Set-Cookie')
    if (!session && !(page && answer.ok)) return answer
    const local = new Headers(answer.headers)
    if (session) {
      local.set('Set-Cookie', session.replace('__Host-UE=', cookie).replace(' Secure;', ''))
      return new Response(null, { status: answer.status, headers: local })
    }
    for (const name of ['ETag', 'Content-Length', 'Accept-Ranges']) local.delete(name)
    local.set('Cache-Control', 'no-store')
    return new Response((await answer.text()).replace('<head>', () => `<head><script data-web="${env.WEB_ORIGIN}">${env.FRAMES}</script>`), { headers: local })
  },
}
