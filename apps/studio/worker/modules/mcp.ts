// The MCP server for the AI of a user: Streamable HTTP without sessions, one JSON answer for each request.
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { authMiddleware, type StudioWorkerContext } from '../auth.ts'
import { draftLink } from './draft.ts'
import { submit } from './submit.ts'
import { answered, failed, GUIDES, INSTRUCTIONS, isKind, record, TOOLS, type ToolResult } from './tools.ts'

const isDraftId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{32}$/.test(value)

async function open(env: Env, uid: string, wanted: unknown, wantedKind: unknown): Promise<ToolResult> {
  let draft = wanted
  let kind = wantedKind
  if (draft === undefined) {
    if (!isKind(kind)) return failed('Say with kind whether to begin a "room" or a "world".')
    const id = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replaceAll('+', '-').replaceAll('/', '_')
    if (await env.MODULE_DRAFT.getByName(id).create(uid, kind)) draft = id
  } else if (!isDraftId(draft) || !(await env.MODULE_DRAFT.getByName(draft).isOwnedBy(uid))) {
    return failed('There is no such draft in this account. Leave draft out to begin a new one.')
  } else kind = await env.MODULE_DRAFT.getByName(draft).kind()
  const { results } = await env.CONTENT_DB.prepare(
    'SELECT id AS draft, kind, name, updated_at AS changed FROM module_drafts WHERE owner_uid = ?1 AND id IS NOT ?2 ORDER BY updated_at DESC'
  ).bind(uid, draft ?? null).all()
  return isDraftId(draft) && isKind(kind)
    ? answered({ draft, kind, link: draftLink(env, draft, kind), otherDrafts: results, guide: GUIDES[kind] })
    : failed(`This account already has ${results.length} drafts, which is the limit. Continue one of them: ${JSON.stringify(results)}`)
}

async function call(env: Env, uid: string, name: unknown, { draft, kind, code, licence }: Record<string, unknown>): Promise<ToolResult | null> {
  if (name === 'open') return open(env, uid, draft, kind)
  if (name !== 'run' && name !== 'submit') return null
  if (!isDraftId(draft)) return failed('draft must be the ID that open returned.')
  if (name === 'submit') return submit(env, uid, draft, licence)
  if (typeof code !== 'string' || !code.trim()) return failed('code must be JavaScript.')
  return env.MODULE_DRAFT.getByName(draft).run(uid, code)
}

export const mcp = new Hono<StudioWorkerContext>()

mcp.post('/', authMiddleware, bodyLimit({ maxSize: 1024 * 1024 }), async (c) => {
  const message = record(await c.req.json().catch(() => null))
  const { id, method } = message
  const answer = (body: { result: unknown } | { error: { code: number; message: string } }) => c.json({ jsonrpc: '2.0', id: id ?? null, ...body })
  if (typeof method !== 'string') return answer({ error: { code: -32600, message: 'This is no JSON-RPC request.' } })
  if (id === undefined) return c.body(null, 202)
  if (method === 'initialize') {
    return answer({ result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'anify-studio', version: '1.0.0' }, instructions: INSTRUCTIONS } })
  }
  if (method === 'ping') return answer({ result: {} })
  if (method === 'tools/list') return answer({ result: { tools: TOOLS } })
  if (method !== 'tools/call') return answer({ error: { code: -32601, message: `method not found: ${method}` } })
  const params = record(message.params)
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
