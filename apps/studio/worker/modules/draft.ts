import type { DraftRoom } from '@anify/module-contract/room'
import { DurableObject } from 'cloudflare:workers'
import { z } from 'zod'
import { MAX_PICTURES, type ToolResult, failed } from './tools.ts'

const MAX_DRAFTS = 20
const MAX_RUNS = 200
const LIFETIME = 30 * 24 * 60 * 60 * 1000
// One stored value holds at most 2 MB, and a model is at most 3 MB.
const HALF_MODEL = 1.5 * 1024 * 1024
const MAX_ANSWER = 4_000_000
const MAX_TEXT = 100_000

/** What the page sends back after a run. Whoever has the link can send it, so nothing in it is trusted. */
const answerFormat = z.object({
  job: z.string(),
  value: z.unknown().optional(),
  error: z.string().nullish(),
  logs: z.array(z.string()),
  ms: z.number(),
  issues: z.array(z.string()),
  pictures: z.array(z.string().max(700_000).regex(/^\/9j\/[A-Za-z0-9+/]+={0,2}$/)).max(MAX_PICTURES),
})
type Answer = z.infer<typeof answerFormat>

function readAnswer(data: string | ArrayBuffer): Answer | undefined {
  if (typeof data !== 'string' || data.length > MAX_ANSWER) return undefined
  try {
    return answerFormat.safeParse(JSON.parse(data)).data
  } catch {
    return undefined
  }
}

export const draftLink = (env: Env, id: string) => `${env.STUDIO_ORIGIN}/room/${id}`

/** One draft of a room, named by the secret part of its link. It keeps the files and passes code to the page that shows the room. */
export class ModuleDraft extends DurableObject<Env> {
  protected patience = 40_000
  private tail: Promise<unknown> = Promise.resolve()
  private waiting?: { job: string; resolve: (answer: Answer | 'unreadable') => void }

  /** False when the account has too many drafts. */
  async create(uid: string): Promise<boolean> {
    await this.ctx.storage.put('owner', uid)
    // First, so that a draft without its row disappears too.
    await this.ctx.storage.setAlarm(Date.now() + LIFETIME)
    const { meta } = await this.env.CONTENT_DB.prepare(
      `INSERT INTO module_drafts (id, kind, owner_uid)
       SELECT ?1, 'room', ?2 WHERE (SELECT COUNT(*) FROM module_drafts WHERE owner_uid = ?2) < ?3`
    ).bind(this.ctx.id.name, uid, MAX_DRAFTS).run()
    if (!meta.changes) await this.ctx.storage.deleteAll()
    return meta.changes > 0
  }

  async exists(): Promise<boolean> {
    return (await this.owner()) !== undefined
  }

  async isOwnedBy(uid: string): Promise<boolean> {
    return (await this.owner()) === uid
  }

  /** Replaces the room and its model together. Without a cover the last one stays. */
  async save(room: DraftRoom, model: Uint8Array, cover?: Uint8Array): Promise<boolean> {
    if (!(await this.exists())) return false
    // One call, which stores everything or nothing.
    await this.ctx.storage.put({
      room,
      model1: model.slice(0, HALF_MODEL),
      model2: model.slice(HALF_MODEL),
      ...(cover && { cover }),
    })
    await this.ctx.storage.setAlarm(Date.now() + LIFETIME)
    await this.env.CONTENT_DB.prepare('UPDATE module_drafts SET name = ?2, updated_at = CURRENT_TIMESTAMP WHERE id = ?1')
      .bind(this.ctx.id.name, room.name.zh || room.name.en)
      .run()
    return true
  }

  async read(): Promise<{ room: DraftRoom; model: Uint8Array<ArrayBuffer>; cover?: Uint8Array<ArrayBuffer> } | null> {
    const saved = await this.ctx.storage.get<unknown>(['room', 'model1', 'model2', 'cover'])
    if (!saved.has('room')) return null
    const [first, second] = [saved.get('model1'), saved.get('model2')] as Uint8Array[]
    const model = new Uint8Array(first.length + second.length)
    model.set(first)
    model.set(second, first.length)
    return { room: saved.get('room') as DraftRoom, model, cover: saved.get('cover') as Uint8Array<ArrayBuffer> | undefined }
  }

  /** Runs the code of the owner's AI on the page, one after the other. */
  run(uid: string, code: string): Promise<ToolResult> {
    const result = this.tail.then(async () => {
      if (!(await this.isOwnedBy(uid))) return failed('There is no such draft in this account. Call open.')
      const runs = (await this.ctx.storage.get<number>('runs')) ?? 0
      if (runs >= MAX_RUNS) return failed(`This draft has used all its ${MAX_RUNS} runs. Submit it, or call open without a draft to begin another one.`)
      const link = draftLink(this.env, this.ctx.id.name!)
      const phone = this.phones().at(-1)
      if (!phone) return failed(`Nobody has the room open. Ask the user to open ${link} and to keep it on the screen, then call run again.`)
      await this.ctx.storage.put('runs', runs + 1)
      const answer = await this.ask(phone, code)
      if (!answer) return failed('The page did not answer within 40 seconds. Most likely it is not on the screen, where the phone pauses it: ask the user to bring it back. The code may still run then, so look at the room before you send it again. If that does not help, the page may be stuck in an endless loop: ask the user to reload it. The room is then as it was after the last run that ended.')
      if (answer === 'unreadable') return failed(`The page answered something that cannot be passed on. Return less, and take at most ${MAX_PICTURES} photos in one run.`)
      const { job: _, pictures, ...rest } = answer
      const text = JSON.stringify(rest)
      return {
        isError: Boolean(rest.error),
        content: [
          { type: 'text' as const, text: text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}… (cut off here, return or log less)` : text },
          ...pictures.map((data) => ({ type: 'image' as const, data, mimeType: 'image/jpeg' })),
        ],
      }
    })
    this.tail = result.catch(() => undefined)
    return result
  }

  /** The WebSocket of the page. */
  async fetch(): Promise<Response> {
    if (!(await this.exists())) return new Response(null, { status: 404 })
    const [page, phone] = Object.values(new WebSocketPair())
    const last = this.phones().at(-1)?.deserializeAttachment() ?? 0
    this.ctx.acceptWebSocket(phone)
    phone.serializeAttachment(last + 1)
    return new Response(null, { status: 101, webSocket: page })
  }

  async webSocketMessage(_: WebSocket, data: string | ArrayBuffer): Promise<void> {
    if (!this.waiting) return
    const answer = readAnswer(data)
    // Something else is the late answer to a run that was given up.
    if (!answer || answer.job === this.waiting.job) this.waiting.resolve(answer ?? 'unreadable')
  }

  /** Answers the goodbye of a page, which otherwise counts as open for seconds. */
  async webSocketClose(socket: WebSocket): Promise<void> {
    socket.close()
  }

  /** Nothing happened for a long time. */
  async alarm(): Promise<void> {
    // Comes again when D1 fails for longer than the runtime retries. deleteAll also ends it.
    await this.ctx.storage.setAlarm(Date.now() + 60 * 60 * 1000)
    await this.env.CONTENT_DB.prepare('DELETE FROM module_drafts WHERE id = ?1').bind(this.ctx.id.name).run()
    await this.ctx.storage.deleteAll()
  }

  private owner(): Promise<string | undefined> {
    return this.ctx.storage.get<string>('owner')
  }

  /** The open pages, the one that came last at the end. */
  private phones(): WebSocket[] {
    return this.ctx.getWebSockets()
      .filter(({ readyState }) => readyState === WebSocket.OPEN)
      .sort((a, b) => a.deserializeAttachment() - b.deserializeAttachment())
  }

  private async ask(phone: WebSocket, code: string): Promise<Answer | 'unreadable' | undefined> {
    const job = crypto.randomUUID()
    let timer
    try {
      return await new Promise<Answer | 'unreadable' | undefined>((resolve) => {
        this.waiting = { job, resolve }
        timer = setTimeout(resolve, this.patience)
        phone.send(JSON.stringify({ job, code }))
      })
    } finally {
      clearTimeout(timer)
      this.waiting = undefined
    }
  }
}
