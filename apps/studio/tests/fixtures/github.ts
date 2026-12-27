/// <reference types="node" />
import { createHash, createHmac } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { exportPKCS8, generateKeyPair, jwtVerify } from 'jose'

type Files = Map<string, string>
type Pull = { number: number; title: string; body: string; head: { ref: string; repo: { full_name: string } }; base: { ref: string }; html_url: string; state: string }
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
  refs.set('main', addCommit(addTree(new Map([['README.md', addBlob(Buffer.from('Modules'))]])), [], 'Begin'))

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function answer(method: string, path: string, query: URLSearchParams, body: any): unknown {
    const [, name, last] = /^(.*?)(?:\/([^/]+))?$/.exec(path)!
    if (path === '/installation') return { id: 7 }
    if (path === '/git/ref/heads/main') return { object: { sha: refs.get('main') } }
    if (path.startsWith('/git/refs/heads/')) {
      const branch = path.slice('/git/refs/heads/'.length)
      if (!refs.has(branch)) return undefined
      refs.set(branch, body.sha)
      return {}
    }
    if (path === '/git/refs') return refs.set(body.ref.slice('refs/heads/'.length), body.sha) && {}
    if (path === '/git/blobs') return { sha: addBlob(Buffer.from(body.content, body.encoding)) }
    if (path === '/git/trees') return { sha: addTree(new Map([...trees.get(body.base_tree)!, ...body.tree.map((entry: { path: string; sha: string }) => [entry.path, entry.sha])])) }
    if (path === '/git/commits') return { sha: addCommit(body.tree, body.parents, body.message) }
    if (name === '/git/commits') return { sha: last, tree: { sha: commits.get(last)!.tree } }
    if (name === '/git/trees') return { truncated: false, tree: entriesOf(trees.get(commits.get(last)?.tree ?? last)!) }
    if (name === '/statuses') return statuses.push({ commit: last, ...body }) && {}
    if (path === '/pulls' && method === 'GET') {
      const size = Number(query.get('per_page'))
      return pulls.filter(({ state }) => state === query.get('state')).slice((Number(query.get('page')) - 1) * size).slice(0, size)
    }
    if (path === '/pulls') {
      const pull = { number: pulls.length + 1, title: body.title, body: body.body, head: { ref: body.head, repo: { full_name: repo } }, base: { ref: body.base }, html_url: `https://github.test/${repo}/pull/${pulls.length + 1}`, state: 'open' }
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

  /** Tells Studio of a push, as GitHub does. */
  async function deliver({ event = 'push', ref = 'refs/heads/main', key = secret } = {}) {
    const body = JSON.stringify({ ref, repository: { full_name: repo } })
    const signature = `sha256=${createHmac('sha256', key).update(body).digest('hex')}`
    return (await fetch(webhook, { method: 'POST', body, headers: { 'X-GitHub-Event': event, 'X-Hub-Signature-256': signature } })).status
  }
  /** Changes files on main, or removes those that are null. */
  async function push(changes: Record<string, Uint8Array | null>, message = 'Change') {
    const files = new Map(filesOf('main'))
    for (const [path, bytes] of Object.entries(changes)) {
      if (bytes) files.set(path, addBlob(Buffer.from(bytes)))
      else files.delete(path)
    }
    refs.set('main', addCommit(addTree(files), [refs.get('main')!], message))
    return deliver()
  }

  return {
    origin, app, pulls, statuses, hooks, requests, deliver, push,
    /** Where to tell of pushes. */
    connect(url: string) { webhook = url },
    read: (branch: string) => new Map([...filesOf(branch)].map(([path, sha]) => [path, blobs.get(sha)!])),
    commitOf: (branch: string) => ({ sha: refs.get(branch)!, ...commits.get(refs.get(branch)!)! }),
    merge(number: number) {
      const { head } = pulls[number - 1]
      pulls[number - 1].state = 'closed'
      const folder = `rooms/${head.ref.slice('room/'.length)}/`
      return push(Object.fromEntries([...filesOf(head.ref)].filter(([path]) => path.startsWith(folder)).map(([path, sha]) => [path, blobs.get(sha)!])), `Merge ${head.ref}`)
    },
    /** Takes a room out of main again. */
    revert: (id: string) => push(Object.fromEntries([...filesOf('main').keys()].filter((path) => path.startsWith(`rooms/${id}/`)).map((path) => [path, null]))),
    close: () => { server.close(); server.closeAllConnections() },
  }
}
