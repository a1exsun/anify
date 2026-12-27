// The repository of the modules on GitHub, which holds nothing but content. Studio reaches it as a GitHub App that is installed there alone.
import { ROOM_FILES } from '@anify/module-contract/publish-room'
import type { Room } from '@anify/module-contract/room'
import { importPKCS8, SignJWT } from 'jose'

/** The three secrets are missing where nobody can submit a room. */
export type ModulesEnv = Env & { GITHUB_APP_ID?: string; GITHUB_APP_KEY?: string; GITHUB_WEBHOOK_SECRET?: string }
type Entry = { path: string; type: string; sha: string; size?: number }
type PullRequest = { number: number; html_url: string; head: { ref: string; repo: { full_name: string } | null } }

class GitHubError extends Error {
  constructor(readonly status: number, path: string, answer: string) {
    super(`GitHub answered ${status} to ${path}: ${answer.slice(0, 300)}`)
  }
}

/** Whether GitHub sent this body. */
export async function isSigned(secret: string, signature: string | undefined, body: ArrayBuffer): Promise<boolean> {
  const [, hex] = /^sha256=([0-9a-f]{64})$/.exec(signature ?? '') ?? []
  if (!hex) return false
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  return crypto.subtle.verify('HMAC', key, Uint8Array.from(hex.match(/../g)!, (byte) => parseInt(byte, 16)), body)
}

function base64(bytes: Uint8Array): string {
  let text = ''
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  return btoa(text)
}

/** An indented block, in which GitHub neither notifies @names nor closes issues. */
const quoted = (...lines: string[]) => lines.join('\n').split(/\r?\n/).map((line) => `    ${line}`).join('\n')

const describe = ({ id, name, description, author }: Room, repo: string, commit: string) => `![preview.jpg](https://raw.githubusercontent.com/${repo}/${commit}/rooms/${id}/preview.jpg)

${quoted(name.zh, description.zh)}

${quoted(name.en, description.en)}

${quoted(`Author: ${author}`)}

License: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
`

/** Signs in to the repository, or gives null when this deployment has none. */
export async function connectModules({ GITHUB_API, MODULES_REPO, GITHUB_APP_ID, GITHUB_APP_KEY }: ModulesEnv) {
  if (!GITHUB_APP_ID || !GITHUB_APP_KEY) return null
  let token = await new SignJWT()
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer(GITHUB_APP_ID)
    // The clock of GitHub may be behind.
    .setIssuedAt('1 minute ago')
    .setExpirationTime('5 minutes')
    .sign(await importPKCS8(GITHUB_APP_KEY, 'RS256'))

  async function send(path: string, method = 'GET', body?: unknown, accept = 'application/vnd.github+json'): Promise<Response> {
    const response = await fetch(`${GITHUB_API}${path}`, {
      method,
      headers: { Accept: accept, Authorization: `Bearer ${token}`, 'User-Agent': 'anify-studio', 'X-GitHub-Api-Version': '2022-11-28' },
      ...(body !== undefined && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(30_000),
    })
    if (!response.ok) throw new GitHubError(response.status, path, await response.text())
    return response
  }
  const repo = `/repos/${MODULES_REPO}`
  const call = async <T>(path: string, method?: string, body?: unknown) => await (await send(`${repo}${path}`, method, body)).json() as T

  const { id } = await call<{ id: number }>('/installation')
  token = (await (await send(`/app/installations/${id}/access_tokens`, 'POST')).json() as { token: string }).token

  const main = async () => (await call<{ object: { sha: string } }>('/git/ref/heads/main')).object.sha

  return {
    main,

    /** What is in a folder. A commit stands for its whole content. */
    async folder(sha: string): Promise<Entry[]> {
      const { tree, truncated } = await call<{ tree: Entry[]; truncated: boolean }>(`/git/trees/${sha}`)
      // The missing entries would look like rooms that were removed.
      if (truncated) throw new Error(`GitHub did not list all of ${sha}`)
      return tree
    },

    async file(sha: string): Promise<Uint8Array<ArrayBuffer>> {
      return new Uint8Array(await (await send(`${repo}/git/blobs/${sha}`, 'GET', undefined, 'application/vnd.github.raw+json')).arrayBuffer())
    },

    /** Shows at the commit why a room in it was not published. */
    refuse: (commit: string, id: string, issue: string) =>
      call(`/statuses/${commit}`, 'POST', { state: 'failure', context: `rooms/${id}`, description: issue.slice(0, 140) }),

    /** The open pull requests of Studio, by the ID of their room. */
    async pullRequests(): Promise<Map<string, PullRequest>> {
      const found = new Map<string, PullRequest>()
      for (let page = 1; ; page += 1) {
        const pulls = await call<PullRequest[]>(`/pulls?state=open&per_page=100&page=${page}`)
        for (const pull of pulls) {
          // A fork can give its branch the same name.
          if (pull.head.repo?.full_name === MODULES_REPO && pull.head.ref.startsWith('room/')) found.set(pull.head.ref.slice('room/'.length), pull)
        }
        if (pulls.length < 100) return found
      }
    },

    /** Puts the room into one commit on top of main and opens a pull request or renews the open one. Null when main already has exactly this room. */
    async propose(room: Room, model: Uint8Array, preview: Uint8Array, open?: PullRequest): Promise<string | null> {
      const contents = [new TextEncoder().encode(`${JSON.stringify(room, null, 2)}\n`), model, preview]
      const parent = await main()
      const base = (await call<{ tree: { sha: string } }>(`/git/commits/${parent}`)).tree.sha
      const files = await Promise.all(ROOM_FILES.map(async (name, at) => ({
        path: `rooms/${room.id}/${name}`,
        mode: '100644',
        type: 'blob',
        sha: (await call<{ sha: string }>('/git/blobs', 'POST', { content: base64(contents[at]), encoding: 'base64' })).sha,
      })))
      const tree = (await call<{ sha: string }>('/git/trees', 'POST', { base_tree: base, tree: files })).sha
      if (tree === base) return null
      const commit = (await call<{ sha: string }>('/git/commits', 'POST', { message: `Add the room ${room.id}`, tree, parents: [parent] })).sha
      const branch = `room/${room.id}`
      try {
        await call(`/git/refs/heads/${branch}`, 'PATCH', { sha: commit, force: true })
      } catch (error) {
        // What GitHub says of a branch that does not exist.
        if (!(error instanceof GitHubError) || ![404, 422].includes(error.status)) throw error
        await call('/git/refs', 'POST', { ref: `refs/heads/${branch}`, sha: commit })
      }
      const text = { title: room.name.en.trim().replace(/\s+/g, ' '), body: describe(room, MODULES_REPO, commit) }
      const { html_url } = open
        ? await call<PullRequest>(`/pulls/${open.number}`, 'PATCH', text)
        : await call<PullRequest>('/pulls', 'POST', { ...text, head: branch, base: 'main' })
      return html_url
    },
  }
}
