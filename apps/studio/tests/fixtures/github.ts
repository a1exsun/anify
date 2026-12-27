/// <reference types="node" />
import { createHash, createHmac } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { exportPKCS8, generateKeyPair, jwtVerify } from 'jose'

type Files = Map<string, string>
type Pull = { number: number; title: string; body: string; head: { ref: string; sha: string; repo: { full_name: string } }; base: { ref: string }; html_url: string; state: string }
type Status = { commit: string; state: string; context: string; description: string }

const sha1 = (...parts: Array<string | Uint8Array>) => parts.reduce((hash, part) => hash.update(part), createHash('sha1')).digest('hex')

/** Stands in for the part of GitHub that Studio uses: one repository with its files, branches and pull requests, and the App that is installed there. */
export async function startGitHub({ repo, secret, port = 0 }: { repo: string; secret: string; port?: number }) {
  const { publicKey, privateKey } = await generateKeyPair('RS256', { extractable: true })
  const app = { id: '1234', key: await exportPKCS8(privateKey) }
  const token = 'installation-token'
  const blobs = new Map<string, Buffer>()
  const trees = new Map<string, Files>()
  const commits = new Map<string, { tree: string; parents: string[]; message: string }>()
  const refs = new Map<string, string>()
  const pulls: Pull[] = []
  const statuses: Status[] = []
  let webhook = ''
  let origin = ''

  const addBlob = (bytes: Buffer) => {
    const sha = sha1(`blob ${bytes.length}\0`, bytes)
    blobs.set(sha, bytes)
    return sha
  }
  const addTree = (files: Files) => {
    const sha = sha1(JSON.stringify([...files].sort(([a], [b]) => (a < b ? -1 : 1))))
    trees.set(sha, files)
    return sha
  }
  const addCommit = (tree: string, parents: string[], message: string) => {
    const sha = sha1(tree, message, ...parents, String(commits.size))
    commits.set(sha, { tree, parents, message })
    return sha
  }
  const filesOf = (branch: string) => trees.get(commits.get(refs.get(branch)!)!.tree)!
  /** One level of a tree, whose folders are trees again. */
  const entriesOf = (files: Files) => {
    const folders = new Map<string, Files>()
    const entries = []
    for (const [path, sha] of files) {
      const [name, ...rest] = path.split('/')
      if (rest.length) folders.set(name, (folders.get(name) ?? new Map()).set(rest.join('/'), sha))
      else entries.push({ path, type: 'blob', mode: '100644', sha, size: blobs.get(sha)!.length })
    }
    for (const [path, inside] of folders) entries.push({ path, type: 'tree', mode: '040000', sha: addTree(inside) })
    return entries
  }
  refs.set('dev', addCommit(addTree(new Map([['README.md', addBlob(Buffer.from('Framework'))]])), [], 'Begin'))

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function answer(method: string, path: string, query: URLSearchParams, body: any): unknown {
    const [, name, last] = /^(.*?)(?:\/([^/]+))?$/.exec(path)!
    if (path === '/installation') return { id: 7 }
    if (path.startsWith('/git/ref/heads/')) {
      const sha = refs.get(decodeURIComponent(path.slice('/git/ref/heads/'.length)))
      return sha && { object: { sha } }
    }
    if (path.startsWith('/git/refs/heads/')) {
      const branch = decodeURIComponent(path.slice('/git/refs/heads/'.length))
      if (!refs.has(branch)) return undefined
      if (method === 'DELETE') return refs.delete(branch)
      refs.set(branch, body.sha)
      // An open pull request follows its branch.
      for (const { head, state } of pulls) if (state === 'open' && head.ref === branch) head.sha = body.sha
      return {}
    }
    if (path === '/git/refs') return refs.set(body.ref.slice('refs/heads/'.length), body.sha) && {}
    if (path === '/git/blobs') return { sha: addBlob(Buffer.from(body.content, body.encoding)) }
    if (path === '/git/trees') {
      // An entry without a content removes the file.
      const files = new Map<string, string | null>(trees.get(body.base_tree)!)
      for (const { path, sha } of body.tree) files.set(path, sha)
      const missing = [...files.values()].find((sha) => sha !== null && !blobs.has(sha))
      if (missing) throw new Error(`${missing} is not a blob`)
      return { sha: addTree(new Map([...files].flatMap(([path, sha]) => (sha === null ? [] : [[path, sha]])))) }
    }
    if (path === '/git/commits') return { sha: addCommit(body.tree, body.parents, body.message) }
    if (name === '/git/commits') return { sha: last, tree: { sha: commits.get(last)!.tree } }
    if (name === '/git/trees') return { truncated: false, tree: entriesOf(trees.get(commits.get(last)?.tree ?? last)!) }
    if (name === '/statuses') return statuses.push({ commit: last, ...body }) && {}
    if (path === '/pulls' && method === 'GET') {
      const size = Number(query.get('per_page'))
      return pulls.filter(({ state }) => state === query.get('state')).slice((Number(query.get('page')) - 1) * size).slice(0, size)
    }
    if (path === '/pulls') {
      const pull = { number: pulls.length + 1, title: body.title, body: body.body, head: { ref: body.head, sha: refs.get(body.head)!, repo: { full_name: repo } }, base: { ref: body.base }, html_url: `https://github.test/${repo}/pull/${pulls.length + 1}`, state: 'open' }
      return pulls.push(pull) && pull
    }
    if (name === '/pulls') return Object.assign(pulls[Number(last) - 1], body)
    return undefined
  }

  /** Runs before each answer, so that a test can wait or act in the middle of something. */
  const hooks = { before: async (_path: string) => {} }
  const requests: string[] = []
  const server = createServer(async (request, response) => {
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const { pathname, searchParams } = new URL(request.url!, origin)
    const send = (status: number, body: unknown) => void response.writeHead(status).end(Buffer.isBuffer(body) ? body : JSON.stringify(body))
    try {
      requests.push(`${request.method} ${pathname}`)
      await hooks.before(pathname)
      const sent = request.headers.authorization?.slice('Bearer '.length) ?? ''
      const path = pathname.startsWith(`/repos/${repo}/`) ? pathname.slice(`/repos/${repo}`.length) : ''
      if (path === '/installation' || pathname === '/app/installations/7/access_tokens') await jwtVerify(sent, publicKey, { issuer: app.id })
      else if (sent !== token) return send(401, { message: 'Bad credentials' })
      if (pathname === '/app/installations/7/access_tokens') return send(201, { token })
      const [, blob] = /^\/git\/blobs\/(\w+)$/.exec(path) ?? []
      const result = blob ? blobs.get(blob) : path && answer(request.method!, path, searchParams, chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : undefined)
      return result ? send(200, result) : send(404, { message: 'Not Found' })
    } catch (error) {
      return send(500, { message: String(error) })
    }
  })
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve))
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  /** Tells Studio of something, as GitHub does. */
  async function deliver(event: string, payload: object, key = secret) {
    const body = JSON.stringify(payload)
    const signature = `sha256=${createHmac('sha256', key).update(body).digest('hex')}`
    return (await fetch(webhook, { method: 'POST', body, headers: { 'X-GitHub-Event': event, 'X-Hub-Signature-256': signature } })).status
  }
  /** Changes files on dev, or removes those that are null. */
  async function push(changes: Record<string, Uint8Array | null>, message = 'Change') {
    const files = new Map(filesOf('dev'))
    for (const [path, bytes] of Object.entries(changes)) {
      if (bytes) files.set(path, addBlob(Buffer.from(bytes)))
      else files.delete(path)
    }
    refs.set('dev', addCommit(addTree(files), [refs.get('dev')!], message))
    return deliver('push', { ref: 'refs/heads/dev' })
  }

  /** Closes a pull request without merging it. */
  function closePull(number: number) {
    const pull = pulls[number - 1]
    pull.state = 'closed'
    return deliver('pull_request', { action: 'closed', pull_request: pull })
  }

  return {
    origin, app, pulls, statuses, hooks, requests, deliver, push, refs, closePull,
    /** Where to tell of what happens. */
    connect(url: string) { webhook = url },
    read: (branch: string) => new Map([...filesOf(branch)].map(([path, sha]) => [path, blobs.get(sha)!])),
    commitOf: (branch: string) => ({ sha: refs.get(branch)!, ...commits.get(refs.get(branch)!)! }),
    async merge(number: number) {
      const { head } = pulls[number - 1]
      const folder = `${head.ref.slice('module/'.length)}/`
      const before = [...filesOf('dev').keys()].filter((path) => path.startsWith(folder)).map((path) => [path, null] as const)
      const after = [...filesOf(head.ref)].filter(([path]) => path.startsWith(folder)).map(([path, sha]) => [path, blobs.get(sha)!] as const)
      Object.assign(pulls[number - 1], { merged: true })
      const status = await push(Object.fromEntries([...before, ...after]), `Merge ${head.ref}`)
      await closePull(number)
      return status
    },
    /** Takes a room or a world out of dev again. */
    revert: (id: string, all = 'rooms') => push(Object.fromEntries([...filesOf('dev').keys()].filter((path) => path.startsWith(`${all}/${id}/`)).map((path) => [path, null]))),
    close: () => { server.close(); server.closeAllConnections() },
  }
}
