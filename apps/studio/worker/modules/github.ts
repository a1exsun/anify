// The repository that takes the modules, which is the one of the framework. Studio reaches it as a GitHub App that is installed there alone.
import { isPicturePath } from '@anify/module-contract'
import type { Character } from '@anify/module-contract/character'
import type { WorldSource } from '@anify/module-contract/check'
import { moduleFolder, type Files, type Kind } from '@anify/module-contract/modules'
import { placeText, type Place } from '@anify/module-contract/place'
import { MODEL_FILE } from '@anify/module-contract/publish-character'
import type { Room } from '@anify/module-contract/room'
import { importPKCS8, SignJWT } from 'jose'

/** The three secrets are missing where nobody can submit a module. */
export type ModulesEnv = Env & { GITHUB_APP_ID?: string; GITHUB_APP_KEY?: string; GITHUB_WEBHOOK_SECRET?: string }
/** The branch that players get the modules of. */
export const BRANCH = 'dev'
const PREFIX = 'module/'
type Entry = { path: string; mode: string; type: string; sha: string; size?: number }
/** Only a room has a place. */
export type Module = { kind: Kind; id: string; files: Files; place?: Place }
export type PullRequest = { number: number; state: string; merged?: boolean; html_url: string; head: { ref: string; sha: string; repo: { full_name: string } | null } }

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
const quoted = (...lines: string[]) => lines.join('\n').split(/\r\n?|\n/).map((line) => `    ${line}`).join('\n')

/** A name in the title of a pull request, which GitHub copies into the commit of a merge: there #1, GH-1 or the address of an issue would close it. */
const plain = (name: string) => name.trim().replace(/\s+/g, ' ').replace(/[#@/]/g, (sign) => String.fromCharCode(sign.charCodeAt(0) + 0xfee0)).replace(/(gh)-(?=\d)/gi, '$1 ')

/** What the reviewer reads. The texts come from strangers. */
function describe({ kind, id, files }: Module, repo: string, commit: string): { title: string; body: string } {
  const data: unknown = JSON.parse(new TextDecoder().decode(files.get(`${kind}.json`)))
  const picture = (path: string) => `![${path}](https://raw.githubusercontent.com/${repo}/${commit}/${moduleFolder(kind, id)}/${path})`
  const licence = '[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)'
  const write = (name: string, ...parts: string[]) => ({ title: `${kind[0].toUpperCase()}${kind.slice(1)}: ${plain(name)}`, body: `${parts.join('\n\n')}\n` })
  if (kind === 'room') {
    const { name, description, author, place } = data as Room
    return write(name.en, picture('preview.jpg'), quoted(name.zh, description.zh), quoted(name.en, description.en), quoted(`Place: ${placeText(place)}`), quoted(`Author: ${author}`), `License: ${licence}`)
  }
  /** Ours keep their copyright. */
  const unless = `License: ${licence}, unless [${kind}s/LICENSE](https://github.com/${repo}/blob/${BRANCH}/${kind}s/LICENSE) names this ${kind}`
  if (kind === 'character') {
    const { name, title, description, greeting, age, persona, adult, author } = data as Character
    const [chinese, english] = (['zh', 'en'] as const).map((language) => quoted(...[name, title, description, greeting].map((text) => text[language])))
    // GitHub does not draw it, so the reviewer opens it elsewhere.
    const model = files.has(MODEL_FILE) ? [`[3D model](https://raw.githubusercontent.com/${repo}/${commit}/${moduleFolder(kind, id)}/${MODEL_FILE})`] : []
    return write(name.en, picture('portrait.webp'), ...model, quoted(`Age: ${age}`, `R18: ${adult ? 'on' : 'off'}`), chinese, english, quoted(persona), quoted(`Author: ${author}`), unless)
  }
  const { author, locales: { zh, en } } = data as WorldSource
  const [chinese, english] = [zh, en].map(({ metadata }) => metadata.world as { name: string; description: string; coverImage?: string })
  const cover = chinese.coverImage ?? ''
  const counts = Object.entries({ ...zh.metadata, campaigns: zh.campaigns }).flatMap(([name, list]) => (Array.isArray(list) ? `${name}: ${list.length}` : []))
  return write(
    english.name,
    isPicturePath(cover) ? picture(cover) : quoted(`Cover: ${cover || 'none'}`),
    quoted(chinese.name, chinese.description),
    quoted(english.name, english.description),
    quoted(counts.join(', '), `pictures: ${files.size - 1}`),
    quoted(`Author: ${author}`),
    unless
  )
}

/** The name that Git gives to a file of this content. */
async function blobSha(bytes: Uint8Array): Promise<string> {
  const head = new TextEncoder().encode(`blob ${bytes.length}\0`)
  const whole = new Uint8Array(head.length + bytes.length)
  whole.set(head)
  whole.set(bytes, head.length)
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1', whole)), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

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

  const head = async (branch: string) => (await call<{ object: { sha: string } }>(`/git/ref/heads/${branch}`)).object.sha

  /** What is in a folder. A commit stands for its whole content. */
  async function folder(sha: string): Promise<Entry[]> {
    const { tree, truncated } = await call<{ tree: Entry[]; truncated: boolean }>(`/git/trees/${sha}`)
    // The missing entries would look like modules that were removed.
    if (truncated) throw new Error(`GitHub did not list all of ${sha}`)
    return tree
  }

  /** The modules of a kind at a commit, each with the version of its folder. */
  async function list(commit: string, kind: Kind): Promise<Map<string, string>> {
    const all = (await folder(commit)).find(({ path, type }) => path === `${kind}s` && type === 'tree')
    return new Map((all ? await folder(all.sha) : []).filter(({ type }) => type === 'tree').map(({ path, sha }) => [path, sha]))
  }

  /** Everything in a folder but the folders in it, whose names are part of the paths. */
  async function files(sha: string): Promise<Entry[]> {
    const inside = await Promise.all((await folder(sha)).map(async (entry) =>
      entry.type === 'tree' ? (await files(entry.sha)).map(({ path, ...rest }) => ({ ...rest, path: `${entry.path}/${path}` })) : [entry]))
    return inside.flat()
  }

  // A fork can give its branch the same name.
  const isOwn = ({ head: { repo } }: PullRequest) => repo?.full_name === MODULES_REPO

  return {
    head,
    list,
    files,

    async file(sha: string): Promise<Uint8Array<ArrayBuffer>> {
      return new Uint8Array(await (await send(`${repo}/git/blobs/${sha}`, 'GET', undefined, 'application/vnd.github.raw+json')).arrayBuffer())
    },

    /** Shows at the commit why a module in it was not published. */
    refuse: (commit: string, folder: string, issue: string) =>
      call(`/statuses/${commit}`, 'POST', { state: 'failure', context: folder, description: issue.slice(0, 140) }),

    /** The open pull requests of Studio, by the folder of their module. */
    async pullRequests(): Promise<Map<string, PullRequest>> {
      const found = new Map<string, PullRequest>()
      for (let page = 1; ; page += 1) {
        const pulls = await call<PullRequest[]>(`/pulls?state=open&per_page=100&page=${page}`)
        for (const pull of pulls) {
          if (isOwn(pull) && pull.head.ref.startsWith(PREFIX)) found.set(pull.head.ref.slice(PREFIX.length), pull)
        }
        if (pulls.length < 100) return found
      }
    },

    /** Removes the branch of a closed pull request that Studio made, unless something newer is on it. */
    async clean(pull: PullRequest): Promise<void> {
      const { ref, sha } = pull.head
      if (!isOwn(pull) || !ref.startsWith(PREFIX)) return
      const branch = ref.split('/').map(encodeURIComponent).join('/')
      try {
        if (await head(branch) === sha) await send(`${repo}/git/refs/heads/${branch}`, 'DELETE')
      } catch (error) {
        // Somebody removed it already.
        if (!(error instanceof GitHubError) || ![404, 422].includes(error.status)) throw error
      }
    },

    /** Puts the module into one commit on top of dev and opens a pull request or renews the open one. Null when dev already has exactly this module. */
    async propose(module: Module, open?: PullRequest): Promise<string | null> {
      const { kind, id } = module
      const place = moduleFolder(kind, id)
      const parent = await head(BRANCH)
      const base = (await call<{ tree: { sha: string } }>(`/git/commits/${parent}`)).tree.sha
      const filesAt = async (commit: string) => {
        const sha = (await list(commit, kind)).get(id)
        return sha ? await files(sha) : []
      }
      const before = await filesAt(parent)
      // GitHub takes about 80 new files a minute, so what it has already is not sent again.
      const known = new Set([...before, ...(open ? await filesAt(open.head.sha) : [])].map(({ sha }) => sha))
      const entry = (path: string, sha: string | null) => ({ path: `${place}/${path}`, mode: '100644', type: 'blob', sha })
      const changed = await Promise.all([...module.files].map(async ([path, bytes]) => {
        const sha = await blobSha(bytes)
        if (!known.has(sha)) await call('/git/blobs', 'POST', { content: base64(bytes), encoding: 'base64' })
        return entry(path, sha)
      }))
      const gone = before.filter(({ path }) => !module.files.has(path)).map(({ path }) => entry(path, null))
      const tree = (await call<{ sha: string }>('/git/trees', 'POST', { base_tree: base, tree: [...changed, ...gone] })).sha
      if (tree === base) return null
      const message = before.length
        ? `feat(${kind}s): Update the ${kind} ${id}, because its author changed it in Studio and wants every player to get the new version`
        : `feat(${kind}s): Add the ${kind} ${id}, because its author built it in Studio and wants to share it with every player`
      const commit = (await call<{ sha: string }>('/git/commits', 'POST', { message, tree, parents: [parent] })).sha
      const branch = `${PREFIX}${place}`
      try {
        await call(`/git/refs/heads/${branch}`, 'PATCH', { sha: commit, force: true })
      } catch (error) {
        // What GitHub says of a branch that does not exist.
        if (!(error instanceof GitHubError) || ![404, 422].includes(error.status)) throw error
        await call('/git/refs', 'POST', { ref: `refs/heads/${branch}`, sha: commit })
      }
      const text = describe(module, MODULES_REPO, commit)
      if (!open) return (await call<PullRequest>('/pulls', 'POST', { ...text, head: branch, base: BRANCH })).html_url
      const { state, html_url } = await call<PullRequest>(`/pulls/${open.number}`, 'PATCH', text)
      // Merged or closed meanwhile, so this version needs a pull request of its own on top of the new dev.
      return state === 'open' ? html_url : this.propose(module)
    },
  }
}
