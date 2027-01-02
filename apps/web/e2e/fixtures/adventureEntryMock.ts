import { expect, type BrowserContext, type Route } from '@playwright/test';

import type { CoreSaveData } from '@/types/engine';
import type { ListedCharacter } from '@anify/module-contract/character';
import type { EngineFixture } from './engineFixture.ts';
import { createRemoteRecord, fulfillWithHost } from './gameApiMock.ts';
import { MEDIA_ORIGIN } from './page.ts';
import { createAdventureSession, createBaseSave } from './save.ts';
import { sse } from './stream.ts';
import { e2eWorld, speakersOf } from './world.ts';

interface Player {
  save: CoreSaveData;
  reality: CoreSaveData | null;
  /** Engine keeps one save per world and character. */
  slots: Map<string, CoreSaveData>;
  receipts: Map<string, { body: string; response: unknown }>;
  /** Kept per save, newest first, like Engine. */
  bookmarks: Map<string, Array<{ taskId: string; sourceSessionId: string; createdAt: string }>>;
}

export interface RecordedRequest {
  uid: string;
  method: string;
  path: string;
  query: URLSearchParams;
  key: string | undefined;
  body: Record<string, unknown> | null;
}

type Fault = (route: Route, commit: () => Promise<void>) => Promise<void>;

/** Two published characters whom no world of the tests has. */
const travellers = (['mira', 'orin'] as const).map((id): ListedCharacter => {
  const name = id === 'mira' ? 'Mira' : 'Orin';
  const both = (text: string) => ({ zh: text, en: text });
  return { schemaVersion: 1, id, author: 'Test author', age: 30, name: both(name), title: both('Traveller'), description: both(`${name} is calm.`), greeting: both('Hello.'), portrait: id === 'mira' ? null : '/assets/characters/Lyra-Oravia.webp', model: null, face: null, figure: null };
});

const MEDIA_INPUT = /^\$anify-adventure-(image|video)$/u;

const WORLDS = { sky: ['Sky Isles', '天空群岛'], sea: ['Sunken Sea', '沉没之海'] } as const;

// Every world reuses the same area ids and NPCs, so any mix-up between worlds becomes visible.
function worldMetadata(requested: string) {
  const id = requested === 'home' ? 'anthromyth' : requested;
  const world = structuredClone(e2eWorld);
  world.isHome = id === 'anthromyth';
  world.world.id = id;
  world.world.name = id in WORLDS ? WORLDS[id as keyof typeof WORLDS][0] : 'Home';
  return world;
}

const AUTH_MODULE = '/src/lib/auth/current-user.ts';

// The browser only ever holds the fake `token-<uid>`, never a Firebase session or a fixture token.
const AUTH_STUB = `
const make = (uid) => ({ uid, email: null, displayName: uid, photoURL: null, emailVerified: true,
  providerData: [], phoneNumber: null, getIdToken: async () => 'token-' + uid });
let user = make(localStorage.getItem('test.uid'));
const listeners = new Set();
window.__switchUser = (uid) => {
  localStorage.setItem('test.uid', uid);
  user = make(uid);
  listeners.forEach((listener) => listener(user));
};
export const e2eUser = user;
export const getCurrentAuthUser = () => user;
export const getAuthToken = () => user.getIdToken();
export function subscribeAuthState(listener) {
  listeners.add(listener);
  queueMicrotask(() => listener(user));
  return () => listeners.delete(listener);
}`;

/** An in-process stand-in for Engine and Codex Shell. Nothing leaves this machine. */
export class AdventureBackend {
  readonly requests: RecordedRequest[] = [];
  readonly remoteAttempts: string[] = [];
  readonly unmocked: string[] = [];
  worlds: string[] = ['sky', 'sea'];
  characters: ListedCharacter[] = [...travellers, ...speakersOf(e2eWorld)];
  readonly unreadableWorlds = new Set<string>();
  /** Runs instead of the next response for a path; calling `commit` applies the request first. */
  readonly faults = new Map<string, Fault>();
  private readonly players = new Map<string, Player>();
  private readonly runs = new Map<string, { text: string; threadId: string }>();
  private readonly threads = new Map<string, Array<Record<string, unknown>>>();
  private nextId = 0;
  private engineText: string | null = null;
  /** Media conversations that have not ended; each makes its Engine task only once `mediaGate` opens. */
  private readonly talking = new Map<string, Promise<void>>();
  mediaGate: Promise<void> = Promise.resolve();
  private readonly answering = new Set<Promise<void>>();
  private readonly engine: EngineFixture | undefined;

  /** With an Engine fixture, every Engine path goes to that loopback process; only Shell and media stay simulated. */
  constructor(engine?: EngineFixture) {
    this.engine = engine;
  }

  player(uid: string): Player {
    let player = this.players.get(uid);
    if (!player) {
      player = {
        save: createBaseSave({ worldId: 'anthromyth', currentAreaId: 'town', adventure: null }),
        reality: null,
        slots: new Map(),
        receipts: new Map(),
        bookmarks: new Map(),
      };
      this.players.set(uid, player);
    }
    return player;
  }

  posts(path: string): RecordedRequest[] {
    return this.requests.filter((request) => request.method === 'POST' && request.path === path);
  }

  /** The next answer to `call`, such as `POST /player/save`, is this refusal, and nothing is committed. */
  refuse(call: string, status: number, error: string): void {
    this.faults.set(call, (route) => route.fulfill({ status, json: { error } }));
  }

  /** The connection breaks before the next answer to `call`: before Engine commits it, or after. */
  lose(call: string, when: 'uncommitted' | 'committed'): void {
    this.faults.set(call, async (route, commit) => {
      if (when === 'committed') await commit();
      await route.abort('connectionreset');
    });
  }

  async install(context: BrowserContext, uid = 'player-a'): Promise<void> {
    await context.addInitScript((initialUid) => {
      if (!localStorage.getItem('test.uid')) localStorage.setItem('test.uid', initialUid);
    }, uid);
    // Local Vite modules skip the handler, which keeps page loads fast; everything else must pass through it.
    const isLocalModule = (url: URL) => url.hostname === '127.0.0.1'
      && /^\/(?:src|node_modules|@|e2e|public)/u.test(url.pathname) && url.pathname !== AUTH_MODULE;
    await context.route((url) => !isLocalModule(url), (route) => {
      const answer: Promise<void> = this.handle(route).finally(() => this.answering.delete(answer));
      this.answering.add(answer);
      return answer;
    });
  }

  /** Answer every open request, then stop. `unrouteAll` alone lets go of the rest as soon as the first one is answered. */
  async uninstall(context: BrowserContext): Promise<void> {
    while (this.answering.size) await Promise.allSettled(this.answering);
    await context.unrouteAll();
  }

  /** Writing the whole save must never take part in a switch. */
  assertIsolated(): void {
    expect(this.unmocked).toEqual([]);
    expect(this.requests.filter(({ method, path }) => path === '/player/save' && method !== 'GET')).toEqual([]);
    for (const { path, key } of this.requests.filter(({ method, path }) => method === 'POST' && path.startsWith('/player/'))) {
      expect(key, path).toMatch(/^[A-Za-z0-9._:-]{1,128}$/u);
    }
  }

  private async handle(route: Route): Promise<void> {
    const request = route.request();
    const url = new URL(request.url());
    // Media links name the media origin, and the Engine fixture has the files.
    if (this.engine && url.origin === MEDIA_ORIGIN) {
      return route.fulfill({ response: await route.fetch({ url: this.engine.url + url.pathname + url.search, maxRetries: 1 }) });
    }
    if (url.hostname !== '127.0.0.1') {
      this.remoteAttempts.push(url.origin);
      return route.abort('blockedbyclient');
    }
    if (url.pathname === AUTH_MODULE) {
      return route.fulfill({ contentType: 'text/javascript', body: AUTH_STUB });
    }
    if (request.isNavigationRequest()) {
      return fulfillWithHost(route);
    }
    if (/^\/(?:r2|health)(?:\/|$)/u.test(url.pathname)) return route.fulfill({ status: 404 });
    if (!url.pathname.startsWith('/api/')) return route.continue();

    const path = url.pathname.replace(/^\/api(?=\/codex)|^\/api\/v1/u, '');
    const uid = (request.headers().authorization ?? '').replace(/^Bearer token-/u, '');
    const method = request.method();
    const body = method === 'POST' ? request.postDataJSON() as Record<string, unknown> : null;
    const key = request.headers()['idempotency-key'];
    this.requests.push({ uid, method, path, query: url.searchParams, key, body });

    const onEngine = this.engine && /^\/(?:worlds|player|characters|adventure-media)(?:\/|$)/u.test(path) ? this.engine : null;
    const respond = async () => {
      if (onEngine) return onEngine.request(uid, method, `${url.pathname}${url.search}`, body, key);
      const [status, json] = this.dispatch(uid, method, path, url.searchParams, body ?? {}, key);
      return { status, json };
    };
    const faultKey = `${method} ${path}`;
    const fault = this.faults.get(faultKey);
    if (fault) {
      this.faults.delete(faultKey);
      let committed: Awaited<ReturnType<typeof respond>> | undefined;
      await fault(route, async () => { committed = await respond(); });
      if (committed) return route.fulfill(committed).catch(() => undefined);
      return;
    }
    if (onEngine) return route.fulfill(await respond());
    if (this.engine && path === '/codex/v1/runs' && method === 'POST' && !MEDIA_INPUT.test(String(body!.input))) await this.openOnEngine(uid, body!);
    const events = /^\/codex\/v1\/runs\/(.+)\/events$/u.exec(path);
    if (events) {
      const run = this.runs.get(events[1])!;
      await this.talking.get(events[1]);
      return route.fulfill(sse(
        ['message.completed', { runId: events[1], messageId: events[1], text: run.text }],
        ['run.completed', { runId: events[1], status: 'completed' }],
      ));
    }
    return route.fulfill(await respond());
  }

  /** Act as the Shell for one opening turn: real Engine tools on the thread the browser asked for. */
  private async openOnEngine(uid: string, body: Record<string, unknown>): Promise<void> {
    const thread = (body.thread as { id?: string }).id!;
    const { game } = await this.engine!.save(uid);
    const operation_id = `browser-opening-${++this.nextId}`;
    await this.engine!.tool(uid, 'anify_start_adventure', { operation_id, ...(game.adventure
      ? { session_intent: 'resume' } : { session_intent: 'new', area_id: game.currentAreaId }) }, thread);
    const text = `${game.companion?.name ?? 'Nobody'} opens ${game.worldId}.`;
    // The prologue arrives with its opening committed, so its first run only binds the thread.
    if (!game.adventure) await this.engine!.tool(uid, 'anify_apply_gm_resolution', { operation_id,
      resolution: { type: 'adventure', narrative: text, choices: ['One', 'Two', 'Three'] } }, thread);
    this.engineText = text;
  }

  /** Act as the Shell for one media conversation: the real Engine tool, then its last words. */
  private async makeMedia(uid: string, runId: string, kind: string, threadId: string): Promise<void> {
    await this.mediaGate;
    await this.engine!.tool(uid, `anify_generate_adventure_${kind}`, { adventure_session_id: (await this.engine!.save(uid)).game.adventure!.sessionId,
      summary: `A new ${kind}.`, prompt: `A new ${kind}.` }, threadId);
    this.threads.get(threadId)!.push({ id: `${runId}:a`, runId, threadId, role: 'assistant', content: 'Queued.' });
    this.talking.delete(runId);
  }

  private dispatch(
    uid: string, method: string, path: string, query: URLSearchParams, body: Record<string, unknown>, key?: string,
  ): [number, unknown] {
    const player = this.player(uid);
    const metadata = /^\/worlds\/([^/]+)\/metadata$/u.exec(path);
    if (metadata) return this.unreadableWorlds.has(metadata[1]) ? [404, { error: 'World not found' }] : [200, worldMetadata(metadata[1])];
    if (path === '/rooms') return [200, { rooms: [] }];
    if (path === '/worlds') {
      const language = query.get('language') === 'zh' ? 1 : 0;
      return [200, this.worlds.map((id) => ({
        id, name: WORLDS[id as keyof typeof WORLDS][language], description: `${id} description`, type: 'sandbox', available: true,
      }))];
    }
    if (path === '/adventure-media') return [200, { tasks: this.media(query.get('adventure_session_id')!) }];
    if (path === '/player/save' && method === 'GET') {
      return [200, { initialized: true, record: { ...createRemoteRecord(player.save), uid } }];
    }
    if (path === '/player/action') {
      if (JSON.stringify(body.active) !== JSON.stringify(this.active(player))) {
        return [409, { error: 'active_slot_mismatch' }];
      }
      const command = String(body.command);
      if (command.startsWith('explore.enter ')) {
        player.save = { ...player.save, pendingAdventureOriginAreaId: 'town', currentAreaId: command.split(' ')[1],
          pendingGmThreadId: `gm:reserved-${++this.nextId}` };
      } else {
        player.save.player.gold -= 10;
        player.save.inventory.push({ itemId: 'healing-potion', name: 'Healing Potion', description: '', kind: 'consumable', quantity: 1 });
      }
      const record: Record<string, unknown> = { ...createRemoteRecord(player.save), uid };
      return [200, { success: true, message: 'Done.', stateChanged: true, data: { record, save: record.game } }];
    }
    // Every draft that a test opens belongs to somebody else.
    if (path.startsWith('/api/studio/drafts/') && method === 'GET') return [404, { error: 'not_found' }];
    if (path === '/characters') return [200, { characters: this.characters }];
    if (path === '/player/media-bookmarks' && method === 'GET') {
      return [200, { active: this.active(player), items: this.bookmarks(player).map((item) => {
        const { kind, summary, url } = this.media(item.sourceSessionId)[0];
        return { ...item, kind, summary, url };
      }) }];
    }
    if (path === '/player/media-bookmarks' || path.startsWith('/player/adventure/')) {
      const receipt = player.receipts.get(key ?? '');
      if (receipt) return receipt.body === JSON.stringify(body) ? [200, receipt.response] : [500, { error: 'receipt_mismatch' }];
      const [status, response] = this.mutate(player, path, body);
      if (status === 200) player.receipts.set(key ?? '', { body: JSON.stringify(body), response });
      return [status, response];
    }
    if (path.startsWith('/codex/')) return this.codex(uid, player, method, path, query, body);
    this.unmocked.push(`${method} ${path}`);
    return [501, { error: 'unmocked' }];
  }

  /** Leave whatever is active, then enter the target; `null` only returns to reality. */
  switchFromAnotherDevice(uid: string, target: { worldId: string; characterId: string } | null): void {
    const player = this.player(uid);
    const active = this.active(player);
    if (active) expect(this.mutate(player, '/player/adventure/leave', { ...active })[0]).toBe(200);
    if (target) expect(this.mutate(player, '/player/adventure/enter', { ...target })[0]).toBe(200);
  }

  private active(player: Player) {
    const { companion, worldId } = player.save;
    return companion ? { worldId, characterId: companion.id } : null;
  }

  private bookmarks(player: Player) {
    const slot = JSON.stringify(this.active(player));
    if (!player.bookmarks.has(slot)) player.bookmarks.set(slot, []);
    return player.bookmarks.get(slot)!;
  }

  private bookmark(player: Player, { active, sourceSessionId, taskId, saved, ...extra }: Record<string, unknown>): [number, unknown] {
    if (active === undefined || Object.keys(extra).length > 0) return [400, { error: 'invalid_media_bookmark' }];
    if (JSON.stringify(active) !== JSON.stringify(this.active(player))) return [409, { error: 'active_slot_mismatch' }];
    const items = this.bookmarks(player);
    const index = items.findIndex((item) => item.taskId === taskId);
    if (!saved) {
      if (index >= 0) items.splice(index, 1);
      return [200, { saved }];
    }
    if (player.save.adventure?.sessionId !== sourceSessionId) return [409, { error: 'adventure_session_changed' }];
    if (index < 0) items.unshift({ taskId: taskId as string, sourceSessionId: sourceSessionId as string, createdAt: new Date().toISOString() });
    return [200, { saved }];
  }

  private mutate(player: Player, path: string, body: Record<string, unknown>): [number, unknown] {
    if (path === '/player/media-bookmarks') return this.bookmark(player, body);
    if (path === '/player/adventure/enter') {
      const character = this.characters.find(({ id }) => id === body.characterId);
      if (!character) return [404, { error: 'character_not_found' }];
      const language = body.language as 'en' | 'zh';
      const companion = { id: character.id, name: character.name[language ?? 'en'], description: character.description[language ?? 'en'] };
      if (!this.worlds.includes(body.worldId as string)) return [404, { error: 'world_not_available' }];
      if (player.reality) return [409, { error: 'adventure_active' }];
      player.reality = player.save;
      const stored = player.slots.get(`${body.worldId}:${companion.id}`);
      if (stored) {
        player.save = stored;
        return [200, { active: { worldId: body.worldId, characterId: companion.id } }];
      }
      player.save = createBaseSave({
        worldId: body.worldId as string, currentAreaId: 'town', companion, adventure: null,
        language,
      });
      return [200, { active: { worldId: body.worldId, characterId: companion.id } }];
    }
    if (!player.reality && player.slots.has(`${body.worldId}:${body.characterId}`)) return [200, { active: null }];
    if (!player.reality || body.worldId !== player.save.worldId || body.characterId !== player.save.companion!.id) {
      return [409, { error: 'adventure_mismatch' }];
    }
    player.slots.set(`${player.save.worldId}:${player.save.companion!.id}`, player.save);
    player.save = player.reality;
    player.reality = null;
    return [200, { active: null }];
  }

  private recordRun(runId: string, text: string, threadId: string, input: unknown): [number, unknown] {
    this.runs.set(runId, { text, threadId });
    this.threads.set(threadId, [...(this.threads.get(threadId) ?? []),
      { id: `${runId}:u`, runId, threadId, role: 'user', content: input },
      { id: `${runId}:a`, runId, threadId, role: 'assistant', content: text }]);
    return [200, { runId, status: 'queued', thread: { id: threadId, kind: 'gm' } }];
  }

  private media(sessionId: string) {
    return [{
      task_id: `ce5002e5-cda2-4aed-ad63-${sessionId.replace(/\D/gu, '').padStart(12, '0')}`, adventure_session_id: sessionId, kind: 'image', status: 'completed',
      url: `${MEDIA_ORIGIN}/${sessionId}.png?expires=4102444800`, summary: `Painting of ${sessionId}`, prompt: 'A quiet clearing.', error: null,
      created_at: 1, updated_at: 2,
    }];
  }

  private codex(
    uid: string, player: Player, method: string, path: string, query: URLSearchParams, body: Record<string, unknown>,
  ): [number, unknown] {
    if (path === '/codex/ready') return [200, { ok: true }];
    if (path === '/codex/v1/messages') {
      return [200, { messages: this.threads.get(query.get('threadId')!) ?? [], nextCursor: null }];
    }
    if (path === '/codex/v1/runs' && method === 'POST') {
      const runId = `run-${++this.nextId}`;
      const kind = this.engine && MEDIA_INPUT.exec(String(body.input))?.[1];
      if (kind) {
        const threadId = (body.thread as { id: string }).id;
        this.runs.set(runId, { text: 'Queued.', threadId });
        this.threads.set(threadId, [...(this.threads.get(threadId) ?? []), { id: `${runId}:u`, runId, threadId, role: 'user', content: body.input }]);
        this.talking.set(runId, this.makeMedia(uid, runId, kind, threadId));
        return [200, { runId, status: 'queued', thread: { id: threadId, kind: 'gm' } }];
      }
      if (this.engineText) return this.recordRun(runId, this.engineText, (body.thread as { id: string }).id, body.input);
      const { worldId, companion, currentAreaId, pendingGmThreadId } = player.save;
      const threadId = (body.thread as { id?: string } | undefined)?.id ?? '';
      const opening = !player.save.adventure;
      const adventure = player.save.adventure ?? createAdventureSession({
        sessionId: `session-${++this.nextId}`, areaId: currentAreaId, gmThreadId: null, turnCount: 0, choices: ['Advance'],
        partyCharacterIds: companion ? [companion.id] : ['lynn', 'lyra'],
      });
      // Like Engine, refuse a run whose thread is not the one this save owns.
      if (threadId !== (adventure.gmThreadId ?? pendingGmThreadId)) return [400, { error: `unbound thread ${threadId}` }];
      let text = `${companion?.name} answers in ${worldId}, ${adventure.sessionId}${opening ? '' : `, turn ${adventure.turnCount + 1}`}.`;
      if (body.input === 'End the adventure') {
        player.save = { ...player.save, adventure: null, currentAreaId: 'town',
          resumeCheckpoint: { ...player.save.resumeCheckpoint, stateNode: 'town' } };
        text += '\n[ADVENTURE_END: {"outcome":"success","flagsSet":[]}]';
      } else {
        player.save = { ...player.save, pendingAdventureOriginAreaId: null, pendingGmThreadId: undefined,
          resumeCheckpoint: { ...player.save.resumeCheckpoint, stateNode: 'adventure.await_choice' },
          adventure: { ...adventure, gmThreadId: threadId, turnCount: adventure.turnCount + 1 } };
      }
      return this.recordRun(runId, text, threadId, body.input);
    }
    const run = /^\/codex\/v1\/runs\/([^/]+)$/u.exec(path);
    if (run) {
      const { text, threadId } = this.runs.get(run[1])!;
      if (this.talking.has(run[1])) return [200, { runId: run[1], status: 'running', thread: { id: threadId, kind: 'gm' } }];
      return [200, { runId: run[1], status: 'completed', finalResponse: text, thread: { id: threadId, kind: 'gm' } }];
    }
    this.unmocked.push(`${method} ${path}`);
    return [501, { error: 'unmocked' }];
  }
}
