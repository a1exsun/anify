// The MCP server for the AI of a user: Streamable HTTP without sessions, one JSON answer for each request.
import type { Place } from '@anify/module-contract/place'
import { place as placeFormat } from '@anify/module-contract/room'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { authMiddleware, type StudioWorkerContext } from '../auth.ts'
import { separateOrigin } from '../../shared/isolated-origin.ts'
import { takenApartments } from './apartments.ts'
import { beginDraft, MAX_DRAFTS, placeOf, putPlace } from './draft.ts'
import { submit } from './submit.ts'
import { answered, CHAT_PAGE, failed, guideOf, INSTRUCTIONS, LICENCE, PLACES, record, TOOLS, type ToolResult } from './tools.ts'

const isDraftId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{32}$/.test(value)

/** Characters are made in the game alone, with the tools that Web has for them. For these tools their drafts do not exist. */
const isBuilt = (kind: unknown): kind is 'room' | 'world' => kind === 'room' || kind === 'world'
const ownsBuilt = async (env: Env, uid: string, draft: string): Promise<boolean> => {
  const stub = env.MODULE_DRAFT.getByName(draft)
  return isBuilt(await stub.kind()) && stub.isOwnedBy(uid)
}
const NO_DRAFT = 'There is no such draft in this account.'

/** The place that an AI names, or nothing when it has another form. */
const readPlace = (value: unknown): Place | undefined => placeFormat.safeParse(value).data
const NO_PLACE = `Ask the user where the room stands, and say it with place: ${PLACES}.`

async function open(env: Env, uid: string, wanted: unknown, wantedKind: unknown, wantedPlace: unknown): Promise<ToolResult> {
  let draft = wanted
  let kind = wantedKind
  if (draft === undefined) {
    if (!isBuilt(kind)) return failed('Say with kind whether to begin a "room" or a "world".')
    const place = kind === 'room' ? readPlace(wantedPlace) : undefined
    if (kind === 'room') {
      const taken = (await takenApartments(env, uid)).map(({ unit }) => unit)
      if (!place) return failed(`${NO_PLACE} These door numbers are taken: ${taken.join(', ')}.`)
      if (place.type === 'apartment' && taken.includes(place.unit)) return failed(`The apartment ${place.unit} is taken, as are ${taken.join(', ')}. Ask the user for a different one.`)
    }
    draft = await beginDraft(env, uid, kind, place) ?? undefined
  } else if (!isDraftId(draft) || !(await ownsBuilt(env, uid, draft))) {
    return failed(`${NO_DRAFT} Leave draft out to begin a new one.`)
  } else kind = await env.MODULE_DRAFT.getByName(draft).kind()
  const { results } = await env.CONTENT_DB.prepare(
    "SELECT id AS draft, kind, name, updated_at AS changed FROM module_drafts WHERE owner_uid = ?1 AND id IS NOT ?2 AND kind <> 'character' ORDER BY updated_at DESC"
  ).bind(uid, draft ?? null).all()
  if (isDraftId(draft) && isBuilt(kind)) {
    const place = await placeOf(env, draft)
    return answered({ draft, kind, ...(kind === 'room' && { place }), link: await env.MODULE_DRAFT.getByName(draft).link(), otherDrafts: results, guide: guideOf(kind, place) })
  }
  return failed(`This account already has ${MAX_DRAFTS} drafts, which is the limit and includes its characters. Continue one of these: ${JSON.stringify(results)}`)
}

async function offerDraft(env: Env, uid: string, draft: string, licence: unknown, wantedPlace: unknown): Promise<ToolResult> {
  if (licence !== LICENCE) return failed(`Tell the user that everything in the draft becomes public under CC BY 4.0, also the name of the author. If they agree, call submit with licence "${LICENCE}".`)
  if (wantedPlace !== undefined) {
    if (await env.MODULE_DRAFT.getByName(draft).kind() !== 'room') return failed('Only a room has a place. Call submit without it.')
    const place = readPlace(wantedPlace)
    if (!place) return failed(NO_PLACE)
    await putPlace(env, draft, place)
  }
  const result = await submit(env, uid, draft)
  if ('refused' in result) return failed(result.refused.text)
  return result.pullRequest
    ? answered({ pullRequest: result.pullRequest, next: 'Give the user this address. The draft appears in the game after a review.' })
    : answered({ next: 'Nothing was submitted, because exactly this is already in the game.' })
}

async function call(env: Env, uid: string, name: unknown, { draft, kind, place, code, licence }: Record<string, unknown>): Promise<ToolResult | null> {
  if (name !== 'open' && name !== 'run' && name !== 'submit') return null
  if (!separateOrigin(env)) return failed('Rooms and worlds are off, because this Studio has no separate address for their pages. Whoever runs it has to set GAME_ORIGIN.')
  if (name === 'open') return open(env, uid, draft, kind, place)
  if (!isDraftId(draft)) return failed('draft must be the ID that open returned.')
  if (!(await ownsBuilt(env, uid, draft))) return failed(`${NO_DRAFT} Call open.`)
  if (name === 'submit') return offerDraft(env, uid, draft, licence, place)
  if (typeof code !== 'string' || !code.trim()) return failed('code must be JavaScript.')
  return env.MODULE_DRAFT.getByName(draft).run(uid, code)
}

/** The page for the chat. The app that shows it lets it reach only what is declared here, which must be the address in the link of a draft. */
async function chatPage(env: Env & { ASSETS: Fetcher }, url: string) {
  const origin = separateOrigin(env)
  if (!origin) return null
  const page = await (await env.ASSETS.fetch(new URL('/chat', url))).text()
  return {
    ...CHAT_PAGE,
    text: page.replace('<html>', `<html data-studio="${origin}">`),
    _meta: { ui: { csp: { connectDomains: [origin, origin.replace(/^http/, 'ws')], resourceDomains: [origin] }, prefersBorder: true } },
  }
}

export const mcp = new Hono<StudioWorkerContext & { Bindings: { ASSETS: Fetcher } }>()

mcp.post('/', authMiddleware, bodyLimit({ maxSize: 1024 * 1024 }), async (c) => {
  const body: unknown = await c.req.json().catch(() => undefined)
  const message = record(body)
  const { id, method } = message
  const answer = (outcome: { result: unknown } | { error: { code: number; message: string } }) => c.json({ jsonrpc: '2.0', id: id ?? null, ...outcome })
  if (body === undefined) return answer({ error: { code: -32700, message: 'This is no JSON.' } })
  if (typeof method !== 'string') return answer({ error: { code: -32600, message: 'This is no JSON-RPC request.' } })
  if (id === undefined) return c.body(null, 202)
  if (method === 'initialize') {
    return answer({ result: { protocolVersion: '2025-06-18', capabilities: { tools: {}, resources: {} }, serverInfo: { name: 'anify-studio', version: '1.0.0' }, instructions: INSTRUCTIONS } })
  }
  if (method === 'ping') return answer({ result: {} })
  if (method === 'tools/list') return answer({ result: { tools: TOOLS } })
  if (method === 'resources/list') return answer({ result: { resources: [CHAT_PAGE] } })
  if (method === 'resources/templates/list') return answer({ result: { resourceTemplates: [] } })
  const params = record(message.params)
  if (method === 'resources/read') {
    if (typeof params.uri !== 'string') return answer({ error: { code: -32602, message: 'uri must name a resource' } })
    const page = params.uri === CHAT_PAGE.uri && (await chatPage(c.env, c.req.url))
    return answer(page ? { result: { contents: [page] } } : { error: { code: -32002, message: 'Resource not found' } })
  }
  if (method !== 'tools/call') return answer({ error: { code: -32601, message: `method not found: ${method}` } })
  try {
    const result = await call(c.env, c.get('auth').uid, params.name, record(params.arguments))
    return answer(result ? { result } : { error: { code: -32602, message: `unknown tool: ${params.name}` } })
  } catch (error) {
    console.error('A tool of the MCP failed', params.name, error)
    return answer({ error: { code: -32603, message: 'Studio could not do this. Try again.' } })
  }
})
// A client asks with GET for a stream of messages, which this server does not have.
mcp.all('/', (c) => c.body(null, 405, { Allow: 'POST' }))
