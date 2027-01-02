import type { WorldLocale, WorldMetadata } from '@anify/module-contract'
import { MAX_MODEL_BYTES, type WorldSource } from '@anify/module-contract/check'
import { CHARACTER_MODEL } from '@anify/module-contract/character-limits'
import { emptyCharacter, type ChatCharacter, type DraftCharacter, type ListedCharacter, type PublishedCharacter } from '@anify/module-contract/character'
import { emailIssues, moduleIssues, written, type Kind, type Publication } from '@anify/module-contract/modules'
import { chatIssues, MODEL_FILE, publication as characterPublication } from '@anify/module-contract/publish-character'
import { publication, publicationIssues, type Pictures } from '@anify/module-contract/publish-world'
import type { Place } from '@anify/module-contract/place'
import { TRIAL } from '@anify/module-contract/trial'
import { signed, type DraftRoom } from '@anify/module-contract/room'
import { DurableObject } from 'cloudflare:workers'
import { z } from 'zod'
import { MAX_PICTURES, type ToolResult, failed } from './tools.ts'
import { trialWorld } from './trial.ts'

export const MAX_DRAFTS = 20
const MAX_RUNS = 200
const LIFETIME = 30 * 24 * 60 * 60 * 1000
// One stored value holds at most 2 MB, so the model of a room or a character is kept in parts.
const MODEL_PART = 1.5 * 1024 * 1024
const MODEL_PARTS = Array.from({ length: Math.ceil(Math.max(MAX_MODEL_BYTES, CHARACTER_MODEL.bytes) / MODEL_PART) }, (_, at) => `model${at + 1}`)
/** Every part, also the empty ones, so that nothing of a longer model before stays. */
const partsOf = (model: Uint8Array) => Object.fromEntries(MODEL_PARTS.map((name, at) => [name, model.slice(at * MODEL_PART, (at + 1) * MODEL_PART)]))
function modelOf(saved: Map<string, unknown>): Uint8Array<ArrayBuffer> {
  const parts = MODEL_PARTS.flatMap((name) => (saved.get(name) as Uint8Array | undefined) ?? [])
  const model = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0))
  let at = 0
  for (const part of parts) {
    model.set(part, at)
    at += part.length
  }
  return model
}
/** The one issue that the page of a character and submit find apart from the form of its files. */
export const NO_PORTRAIT = 'portrait.webp: is missing. Draw one or choose a picture first'
const MAX_ANSWER = 4_000_000
const MAX_TEXT = 100_000

/** What the page sends back after a run. Whoever has the key can send it, so nothing in it is trusted. */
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

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')

/** What the link that changes a draft ends with: 43 characters. */
const newKey = () => base64url(crypto.getRandomValues(new Uint8Array(32)))

/** The ID of a draft, 32 characters that follow from its key but do not lead back to it. Whoever has it can only try the draft out. */
export async function draftId(key: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)))).slice(0, 32)
}

/** Where the player wants the room of a draft to stand, or null when they have not chosen yet. */
export async function placeOf(env: Env, id: string): Promise<Place | null> {
  const place = await env.CONTENT_DB.prepare('SELECT place FROM module_drafts WHERE id = ?1').bind(id).first<string>('place')
  return place && JSON.parse(place)
}

/** Another place than the submitted one is a change of the draft. This takes no apartment yet. */
export async function putPlace(env: Env, id: string, place: Place): Promise<void> {
  await env.CONTENT_DB.prepare('UPDATE module_drafts SET submitted_version = IIF(place IS ?2, submitted_version, version - 1), place = ?2 WHERE id = ?1').bind(id, JSON.stringify(place)).run()
}

/** The ID of a new empty draft, or null when the account has too many. A room needs a place. */
export async function beginDraft(env: Env, uid: string, kind: Kind, place?: Place): Promise<string | null> {
  const key = newKey()
  const id = await draftId(key)
  return await env.MODULE_DRAFT.getByName(id).create(uid, kind, key, place) ? id : null
}

/** What Web shows of a world before the player enters it to try it out. */
type WorldTrial = Pick<WorldMetadata['world'], 'coverImage'> & { worldId: string } & Record<'name' | 'description', Record<'zh' | 'en', string>>
export type Trial = WorldTrial & { version: number }

/** What a player chats with to try out a character. */
export type CharacterTrial = { characterId: string } & ListedCharacter

type Tried = { version: number; trial: WorldTrial | CharacterTrial }

type SavedCharacter = { version: number; character: DraftCharacter; portrait?: Uint8Array<ArrayBuffer>; portraitVersion?: number; modelBytes?: number }

/** What becomes of a file of a character: nothing keeps the last one, and null deletes it. */
type NewFile = Uint8Array<ArrayBuffer> | null | undefined

/** A character as the page in the game reads it. The portrait is only the version it came with, and the 3D model its size in bytes. */
export type Card = { version: number; character: DraftCharacter; portrait: number | null; model: number | null; issues: string[]; trial: boolean }

/** Where a trial is stored: its entries in WORLD_DATA and its files in the bucket. */
type Kept = { entries: string[]; files: string[] }
const NOTHING: Kept = { entries: [], files: [] }

/** Another page saved the draft since this one read it. */
export type Stale = { stale: true }

/** The name under which a picture is stored. */
const stored = (path: string) => `file:${path}`

/** One draft of a module, named by its ID. It keeps the files and passes code to the page that shows them. Characters run no code and have no such page. */
export class ModuleDraft extends DurableObject<Env> {
  protected patience = 40_000
  /** How long a run may wait for those before it. By then the AI has most likely given up and sent it again. */
  protected queueing = 50_000
  /** How long a run waits for a page, because an AI calls it right after open, while the app still loads the page. */
  protected arrival = 15_000
  private tail: Promise<unknown> = Promise.resolve()
  private trying?: Promise<Tried | null>
  private leaving = false
  private waiting?: { job: string; resolve: (answer: Answer | 'unreadable') => void }

  /** False when the account has too many drafts. */
  async create(uid: string, kind: Kind, key: string, place?: Place): Promise<boolean> {
    await this.ctx.storage.put({ kind, key })
    // First, so that a draft without its row disappears too.
    await this.ctx.storage.setAlarm(Date.now() + LIFETIME)
    const { meta } = await this.env.CONTENT_DB.prepare(
      `INSERT INTO module_drafts (id, kind, owner_uid, place)
       SELECT ?1, ?2, ?3, ?5 WHERE (SELECT COUNT(*) FROM module_drafts WHERE owner_uid = ?3) < ?4`
    ).bind(this.ctx.id.name, kind, uid, MAX_DRAFTS, place ? JSON.stringify(place) : null).run()
    if (!meta.changes) await this.ctx.storage.deleteAll()
    return meta.changes > 0
  }

  /** Nothing when there is no such draft. */
  kind(): Promise<Kind | undefined> {
    return this.ctx.storage.get<Kind>('kind')
  }

  /** The link that changes the draft, which a character does not have. Only its owner may get it. */
  async link(): Promise<string | null> {
    const kind = await this.kind()
    return kind === 'character' ? null : `${this.env.GAME_ORIGIN}/${kind}/${await this.ctx.storage.get('key')}`
  }

  /** Only D1 knows the owner, because a new account with the same email takes the drafts over there. */
  async isOwnedBy(uid: string): Promise<boolean> {
    return await this.env.CONTENT_DB.prepare('SELECT 1 FROM module_drafts WHERE id = ?1 AND owner_uid = ?2').bind(this.ctx.id.name, uid).first() !== null
  }

  /** Rises with every save, from 0. */
  private async version(): Promise<number> {
    return (await this.ctx.storage.get<number>('version')) ?? 0
  }

  /** Replaces a room and its model together, when it is still the version `last`. Without a cover the last one stays. */
  async save(last: number, room: DraftRoom, model: Uint8Array, cover?: Uint8Array): Promise<{ version: number } | Stale | null> {
    if ((await this.kind()) !== 'room') return null
    if ((await this.version()) !== last) return { stale: true }
    const version = last + 1
    // One call, which stores everything or nothing.
    await this.ctx.storage.put({
      version,
      room,
      ...partsOf(model),
      ...(cover && { cover }),
    })
    await this.changed(version, room.name.zh || room.name.en, cover ? true : undefined)
    return { version }
  }

  /**
   * Replaces a world, when it is still the version `last`, and says which version of it each of its pictures comes from.
   * `paths` names all pictures, and `files` brings those that are new. Nothing is stored when one is missing. `cover` may be any address, and counts only as one of these pictures.
   */
  async saveWorld(last: number, { name, cover }: { name: string; cover: string }, world: Uint8Array, paths: string[], files: Pictures): Promise<{ missing: string[] } | { version: number; pictures: Record<string, number> } | Stale | null> {
    if ((await this.kind()) !== 'world') return null
    const { version: current, pictures: before } = await this.world()
    if (current !== last) return { stale: true }
    const missing = paths.filter((path) => !files.has(path) && !(path in before))
    if (missing.length > 0) return { missing }
    const version = last + 1
    const pictures = Object.fromEntries(paths.map((path) => [path, files.has(path) ? version : before[path]]))
    const hasCover = paths.includes(cover)
    // Without a pause in between, so everything is stored or nothing.
    await Promise.all([
      this.ctx.storage.put({ world, version, pictures, coverPath: hasCover ? cover : null, ...Object.fromEntries([...files].map(([path, bytes]) => [stored(path), bytes])) }),
      this.ctx.storage.delete(Object.keys(before).filter((path) => !(path in pictures)).map(stored)),
    ])
    await this.changed(version, name, hasCover)
    return { version, pictures }
  }

  /** The world without the pictures themselves. */
  async world(): Promise<{ version: number; world?: Uint8Array<ArrayBuffer>; pictures: Record<string, number> }> {
    const saved = await this.ctx.storage.get<unknown>(['version', 'world', 'pictures'])
    return { version: 0, pictures: {}, ...Object.fromEntries(saved) }
  }

  picture(path: string): Promise<Uint8Array<ArrayBuffer> | undefined> {
    return this.ctx.storage.get(stored(path))
  }

  /** The cover of a world with its path, when it is one of its own pictures. */
  async worldCover(): Promise<{ path: string; picture: Uint8Array<ArrayBuffer> } | null> {
    const path = await this.ctx.storage.get<string | null>('coverPath')
    const picture = path && (await this.picture(path))
    return picture ? { path, picture } : null
  }

  /** Replaces a character, when it is still the version `last`. */
  async saveCharacter(last: number, character: DraftCharacter, { portrait, model }: { portrait?: NewFile; model?: NewFile } = {}): Promise<Card | Stale | null> {
    if ((await this.kind()) !== 'character') return null
    const before = await this.character()
    if (before.version !== last) return { stale: true }
    const version = last + 1
    // Without a pause in between, so everything is stored or nothing.
    await Promise.all([
      this.ctx.storage.put({ version, character, ...(portrait && { portrait, portraitVersion: version }), ...(model && { modelBytes: model.length, ...partsOf(model) }) }),
      portrait === null && this.ctx.storage.delete(['portrait', 'portraitVersion']),
      model === null && this.ctx.storage.delete(['modelBytes', ...MODEL_PARTS]),
    ])
    await this.changed(version, character.name.zh || character.name.en, portrait === undefined ? undefined : portrait !== null)
    // Of what was saved here, because another page may save while D1 answers.
    const picture = portrait === undefined ? before : portrait ? { portrait, portraitVersion: version } : {}
    return this.cardOf({ version, character, portrait: picture.portrait, portraitVersion: picture.portraitVersion, modelBytes: model === undefined ? before.modelBytes : model?.length })
  }

  /** The character without the portrait and the 3D model themselves. */
  async card(): Promise<Card | null> {
    return (await this.kind()) === 'character' ? this.cardOf(await this.character()) : null
  }

  /** The model is not read for it, because it is checked before it is saved. */
  private cardOf({ version, character, portrait, portraitVersion, modelBytes }: SavedCharacter): Card {
    const forChat = this.chatIssues(character)
    const issues = portrait
      ? moduleIssues('character', character.id, new Map([['character.json', written(signed(character))], ['portrait.webp', portrait]]))
      : [...forChat, NO_PORTRAIT]
    return { version, character, portrait: portraitVersion ?? null, model: modelBytes ?? null, issues, trial: version > 0 && forChat.length === 0 }
  }

  private chatIssues(character: DraftCharacter): string[] {
    return [...chatIssues(character), ...emailIssues('character.json', written(character))]
  }

  private async character(): Promise<SavedCharacter> {
    const saved = await this.ctx.storage.get<unknown>(['version', 'character', 'portrait', 'portraitVersion', 'modelBytes'])
    return { version: 0, character: emptyCharacter(), ...Object.fromEntries(saved) }
  }

  portrait(): Promise<Uint8Array<ArrayBuffer> | undefined> {
    return this.ctx.storage.get('portrait')
  }

  /** The 3D model of a character, if it has one. */
  async model(): Promise<Uint8Array<ArrayBuffer> | undefined> {
    const model = modelOf(await this.ctx.storage.get<unknown>(MODEL_PARTS))
    return model.length > 0 ? model : undefined
  }

  /** The files as they are in the repository. A room may still lack its preview.jpg and a character its portrait.webp. Nothing when the draft is empty. All of one version, because nothing else happens here while the storage answers. */
  async files(): Promise<{ version: number; kind: Kind; id: string; files: Map<string, Uint8Array<ArrayBuffer>> } | null> {
    if ((await this.kind()) === 'room') {
      const saved = await this.read()
      if (!saved) return null
      const { version, room, model, cover } = saved
      return { version, kind: 'room', id: room.id, files: new Map([['room.json', written(room)], ['room.glb', model], ...(cover ? [['preview.jpg', cover] as const] : [])]) }
    }
    if ((await this.kind()) === 'character') {
      const [{ version, character, portrait }, model] = await Promise.all([this.character(), this.model()])
      return { version, kind: 'character', id: character.id, files: new Map([['character.json', written(character)], ...(portrait ? [['portrait.webp', portrait] as const] : []), ...(model ? [[MODEL_FILE, model] as const] : [])]) }
    }
    const { version, world, pictures } = await this.world()
    if (!world) return null
    const source = JSON.parse(new TextDecoder().decode(world)) as WorldSource
    const files = await Promise.all(Object.keys(pictures).map(async (path) => [path, (await this.picture(path))!] as const))
    return { version, kind: 'world', id: source.worldId, files: new Map([['world.json', written(source)], ...files]) }
  }

  /** Lets players enter this version of the world for 30 days. Nothing while it has issues. */
  async trial(): Promise<Trial | null> {
    const tried = await this.tryOut('world')
    return tried && { ...(tried.trial as WorldTrial), version: tried.version }
  }

  /** Lets players talk to this version of the character for 30 days. Nothing while something is missing that a chat needs. */
  async characterTrial(): Promise<CharacterTrial | null> {
    return ((await this.tryOut('character'))?.trial as CharacterTrial | undefined) ?? null
  }

  private async tryOut(kind: 'world' | 'character'): Promise<Tried | null> {
    if ((await this.kind()) !== kind || this.leaving) return null
    return (this.trying ??= this.startTrial(kind).finally(() => (this.trying = undefined)))
  }

  private async startTrial(kind: 'world' | 'character'): Promise<Tried | null> {
    const version = await this.version()
    const last = await this.ctx.storage.get<Tried>('trial')
    if (last?.version === version) return last
    // A new ID for every version, so no cache and no save of an earlier one gets in the way.
    const id = `${TRIAL}${this.ctx.id.name}-${version}`
    const trial = kind === 'world' ? await this.tryWorld(id, version) : await this.tryCharacter(id)
    if (!trial) return null
    const tried = { version, trial }
    await this.ctx.storage.put('trial', tried)
    return tried
  }

  private async tryCharacter(id: string): Promise<CharacterTrial | null> {
    const [{ version, character, portrait }, model] = await Promise.all([this.character(), this.model()])
    if (version === 0 || this.chatIssues(character).length > 0) return null
    const { persona: _, ...listed } = await this.keepTrial(await characterPublication({ ...character, id } as ChatCharacter, portrait, model)) as PublishedCharacter
    return { characterId: id, ...listed }
  }

  /** Stores what players try out in a place of its own, which a rule of the bucket empties after the same 30 days, and returns the entry. Nobody can go on with the version before. */
  private async keepTrial({ files, entry }: Publication): Promise<unknown> {
    // Another draft may hold the same picture and keep it for longer.
    const place = (key: string) => key.replace(/^modules\/\w+\//, `trials/${this.ctx.id.name}/`)
    const now: Kept = { entries: [entry.key], files: files.map(({ key }) => place(key)) }
    const { entries, files: older } = (await this.ctx.storage.get<Kept>('kept')) ?? NOTHING
    // Before anything is stored, so that a failure leaves nothing that nobody knows of.
    await this.ctx.storage.put('kept', { entries: [...entries, ...now.entries], files: [...older, ...now.files] })
    const value = files.reduce((text, { key }) => text.replaceAll(`/r2/${key}`, `/r2/${place(key)}`), entry.value)
    await Promise.all(files.map(({ key, bytes, type, sha256 }) => this.env.PUBLIC_FILES.put(place(key), bytes, { httpMetadata: { contentType: type }, sha256 })))
    await this.env.WORLD_DATA.put(entry.key, value, { expirationTtl: LIFETIME / 1000 })
    await this.forgetTrials(now)
    return JSON.parse(value)
  }

  /** Deletes every trial but this one. */
  private async forgetTrials(but = NOTHING): Promise<void> {
    const kept = await this.ctx.storage.get<Kept>('kept')
    if (!kept) return
    const files = kept.files.filter((name) => !but.files.includes(name))
    await Promise.all([
      ...kept.entries.filter((key) => !but.entries.includes(key)).map((key) => this.env.WORLD_DATA.delete(key)),
      files.length > 0 && this.env.PUBLIC_FILES.delete(files),
    ])
    await this.ctx.storage.put('kept', but)
  }

  private async tryWorld(id: string, version: number): Promise<WorldTrial | null> {
    const saved = await this.files()
    if (!saved) return null
    const { 'world.json': world, ...others } = Object.fromEntries(saved.files)
    const source = JSON.parse(new TextDecoder().decode(world)) as WorldSource
    const pictures = new Map(Object.entries(others))
    if (publicationIssues(saved.id, signed(source), pictures).length > 0) return null
    const { worldId, locales: { zh, en } } = await this.keepTrial(await publication(trialWorld(source, id), pictures, version)) as { worldId: string; locales: Record<'zh' | 'en', WorldLocale> }
    const [inChinese, inEnglish] = [zh.metadata.world, en.metadata.world]
    return {
      worldId,
      name: { zh: inChinese.name, en: inEnglish.name },
      description: { zh: inChinese.description, en: inEnglish.description },
      coverImage: inChinese.coverImage,
    }
  }

  private async changed(version: number, name: string, hasCover?: boolean): Promise<void> {
    await this.ctx.storage.setAlarm(Date.now() + LIFETIME)
    await this.env.CONTENT_DB.prepare('UPDATE module_drafts SET name = ?2, has_cover = COALESCE(?3, has_cover), version = MAX(version, ?4), updated_at = CURRENT_TIMESTAMP WHERE id = ?1').bind(this.ctx.id.name, name, hasCover === undefined ? null : Number(hasCover), version).run()
  }

  async read(): Promise<{ version: number; room: DraftRoom; model: Uint8Array<ArrayBuffer>; cover?: Uint8Array<ArrayBuffer> } | null> {
    const saved = await this.ctx.storage.get<unknown>(['version', 'room', ...MODEL_PARTS, 'cover'])
    if (!saved.has('room')) return null
    return { version: saved.get('version') as number, room: saved.get('room') as DraftRoom, model: modelOf(saved), cover: saved.get('cover') as Uint8Array<ArrayBuffer> | undefined }
  }

  /** Runs the code of the owner's AI on the page, one after the other. */
  run(uid: string, code: string): Promise<ToolResult> {
    const asked = Date.now()
    const result = this.tail.then(async () => {
      if (!(await this.isOwnedBy(uid))) return failed('There is no such draft in this account. Call open.')
      if (Date.now() - asked > this.queueing) return failed('This code did not run, because the runs before it took too long. Send it again if it is still needed.')
      const runs = (await this.ctx.storage.get<number>('runs')) ?? 0
      if (runs >= MAX_RUNS) return failed(`This draft has used all its ${MAX_RUNS} runs. Submit it, or call open without a draft to begin another one.`)
      const kind = (await this.kind())!
      let phone = this.phones().at(-1)
      while (!phone && Date.now() - asked < this.arrival) {
        await new Promise((resolve) => setTimeout(resolve, 250))
        phone = this.phones().at(-1)
      }
      if (!phone) return failed(`Nobody has the ${kind} open. Ask the user to open ${await this.link()} and to keep it on the screen, then call run again. A page that says it is open somewhere else has a button to continue there.`)
      await this.ctx.storage.put('runs', runs + 1)
      const answer = await this.ask(phone, code)
      if (!answer) return failed(`The page did not answer within 40 seconds. Most likely it is not on the screen, where the phone pauses it: ask the user to bring it back. The code may still run then, so look at the ${kind} before you send it again. If that does not help, the page may be stuck in an endless loop: ask the user to reload it. The ${kind} is then as it was after the last run that ended.`)
      if (answer === 'unreadable') return failed(`The page answered something that cannot be passed on. Return less, and look at most at ${MAX_PICTURES} pictures in one run.`)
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
    if (!(await this.kind())) return new Response(null, { status: 404 })
    const [page, phone] = Object.values(new WebSocketPair())
    const last = this.phones().at(-1)?.deserializeAttachment() ?? 0
    // They finish what they are doing, tell the user and close.
    for (const older of this.phones()) older.send(JSON.stringify({ replaced: true }))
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
    // The author goes on with what was submitted once. Only its trial ends by itself.
    if (await this.env.CONTENT_DB.prepare("SELECT 1 FROM module_drafts WHERE id = ?1 AND state <> 'draft'").bind(this.ctx.id.name).first()) {
      await this.ctx.storage.delete('trial')
      await this.forgetTrials()
      return this.ctx.storage.setAlarm(Date.now() + LIFETIME)
    }
    await this.remove()
  }

  /** What was submitted stays in the repository. Nobody can go on with a trial. */
  async remove(): Promise<void> {
    // A trial that begins now would store its files after they were deleted.
    this.leaving = true
    try {
      for (const page of this.phones()) page.close()
      await this.trying?.catch(() => undefined)
      await this.forgetTrials()
      await this.env.CONTENT_DB.prepare('DELETE FROM module_drafts WHERE id = ?1').bind(this.ctx.id.name).run()
      await this.ctx.storage.deleteAll()
    } finally {
      this.leaving = false
    }
  }

  /** The open pages, the one that came last at the end. */
  private phones(): WebSocket[] {
    return this.ctx.getWebSockets()
      .filter(({ readyState }) => readyState === WebSocket.OPEN)
      .sort((a, b) => a.deserializeAttachment() - b.deserializeAttachment())
  }

  private async ask(phone: WebSocket, code: string): Promise<Answer | 'unreadable' | undefined> {
    const job = crypto.randomUUID()
    const version = await this.version()
    let timer
    try {
      return await new Promise<Answer | 'unreadable' | undefined>((resolve) => {
        this.waiting = { job, resolve }
        timer = setTimeout(resolve, this.patience)
        phone.send(JSON.stringify({ job, code, version }))
      })
    } finally {
      clearTimeout(timer)
      this.waiting = undefined
    }
  }
}
