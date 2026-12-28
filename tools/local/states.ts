// Puts the whole local data into a known state, so that nobody plays up to it again. A second set of services, in a process
// of its own, plays the game once through the ordinary interfaces and keeps a copy of the data at every state on its way.

import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { cp, rename, rm } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { PHRASES } from '../../apps/codex-shell/src/server/debugScript.ts';
import { createContext, type LocalContext } from './context.ts';
import { startLocal } from './local.ts';

type Player = Awaited<ReturnType<typeof signIn>>;
type State = {
  id: string;
  title: { zh: string; en: string };
  path: string;
  /** Leads here from the state before it. */
  play?: (player: Player) => Promise<unknown>;
  /** The data of another state, and what cannot be kept in a copy: it happens after every jump. */
  live?: { from: string; play: (player: Player) => Promise<unknown> };
};

/** In the order of the walk. Everything is said in Chinese, the language of the save. */
export const STATES: State[] = [
  { id: 'new', title: { zh: '没有存档', en: 'No save' }, path: '/landing' },
  { id: 'home', title: { zh: '首页', en: 'Home' }, path: '/', play: (player) => player.createSave() },
  { id: 'chat', title: { zh: '聊过一轮', en: 'After a chat' }, path: '/?mode=chat', play: (player) => player.chat('记住我喜欢热可可') },
  { id: 'apartment', title: { zh: '公寓', en: 'Apartment' }, path: '/explore', play: async () => undefined },
  { id: 'prologue', title: { zh: '序章开场', en: 'Prologue' }, path: '/intro', play: (player) => player.startPrologue() },
  { id: 'door', title: { zh: '序章的门前', en: 'Prologue, at the door' }, path: '/adventure', play: async (player) => {
    await player.open();
    await player.turns(2);
  } },
  { id: 'battle', title: { zh: '序章的战斗', en: 'Prologue battle' }, path: '/battle', play: (player) => player.turns(4) },
  { id: 'won', title: { zh: '打赢之后', en: 'Battle won' }, path: '/adventure', play: (player) => player.win() },
  { id: 'ending', title: { zh: '序章刚结束', en: 'Prologue over' }, path: '/explore', play: (player) => player.turns(1) },
  { id: 'adventure', title: { zh: '普通冒险', en: 'Adventure' }, path: '/adventure', play: async (player) => {
    await player.enterArea();
    await player.turns(2);
  } },
  { id: 'album', title: { zh: '画册', en: 'Album' }, path: '/cg', play: async (player) => {
    await player.say('[ANIFY_IMMERSIVE_TURN: {"action":"往前走"}]');
    await player.remember('image');
    await player.remember('video');
  } },
  { id: 'failed', title: { zh: '刚失败一次', en: 'After a failure' }, path: '/adventure', play: (player) => player.say(PHRASES.fail.zh, 'failed') },
  { id: 'companion', title: { zh: '同伴的序章', en: 'Prologue of a companion' }, path: '/adventure', play: (player) => player.enterAsCompanion() },
  { id: 'running', title: { zh: '正在回复', en: 'Reply in progress' }, path: '/adventure', live: { from: 'adventure', play: (player) => player.say(PHRASES.slow.zh, 'running') } },
];

/** The test account, using the same interfaces as the page. */
async function signIn({ origins, account, homeWorldId }: LocalContext) {
  const answer = await fetch(`${origins.api}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=local`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: account.email, password: account.password, returnSecureToken: true }),
  });
  const { idToken } = await answer.json() as { idToken: string };
  const call = async (method: 'GET' | 'POST', path: string, body?: object): Promise<any> => {
    const response = await fetch(origins.api + path, {
      method, body: body && JSON.stringify(body),
      headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    });
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
    return response.json();
  };
  const engine = '/engine/api/v1';
  const game = async () => (await call('GET', `${engine}/player/save`)).record.game;
  const active = async () => {
    const { companion, worldId } = await game();
    return companion ? { worldId, characterId: companion.id } : null;
  };
  const action = async (command: string) => call('POST', `${engine}/player/action`, { command, active: await active() });
  const world = async (id: string) => call('GET', `${engine}/worlds/${id}/metadata?language=zh`);

  const run = async (input: string, cast: { gm: boolean; characters: string[] }, thread?: object, wanted = 'completed') => {
    const { runId } = await call('POST', '/shell/v1/runs', { input, ...cast, thread, debug: true });
    for (;;) {
      const { status, error } = await call('GET', `/shell/v1/runs/${runId}`);
      if (status === wanted) return;
      if (!['queued', 'running'].includes(status)) throw new Error(`"${input}" ended as ${status}: ${error}`);
      await sleep(100);
    }
  };
  /** Shell accepts a thread only with the characters that opened it, so these are the ones that the page names. */
  const say = async (input: string, wanted?: string) => {
    const { adventure, companion, pendingGmThreadId, worldId } = await game();
    const { characters, world: { initialPartyCharacterIds } } = await world(worldId);
    const party: string[] = adventure?.partyCharacterIds ?? initialPartyCharacterIds ?? [];
    const speakers: string[] = companion ? [companion.id] : party.flatMap((id) => characters.find((character: { id: string }) => character.id === id)?.characterId ?? []);
    const id = adventure?.gmThreadId ?? pendingGmThreadId;
    await run(input, { gm: true, characters: [...new Set(speakers.sort())] }, id ? { id } : { mode: 'new' }, wanted);
  };
  const open = () => say('@anify-GM');

  return {
    say,
    open,
    createSave: () => call('POST', `${engine}/player/save`, { name: '旅人', worldId: homeWorldId, language: 'zh' }),
    async chat(input: string) {
      const { characters, world: { defaultCharacter } } = await world(homeWorldId);
      await run(input, { gm: false, characters: [characters.find(({ id }: { id: string }) => id === defaultCharacter).characterId] });
    },
    startPrologue: () => call('POST', `${engine}/player/prologue`, { active: null }),
    async turns(count: number) {
      for (let turn = 0; turn < count; turn += 1) await say('继续前进');
    },
    async win() {
      for (let round = 0; ; round += 1) {
        const { battleState, adventure, inventory } = await game();
        if (!battleState && adventure) return;
        if (!battleState || round === 60) throw new Error('The battle was lost.');
        const drinks = battleState.playerCombatant.hp < 40 && inventory.some(({ itemId }: { itemId: string }) => itemId === 'tide-tonic');
        await action(drinks ? 'battle.item tide-tonic' : 'battle.attack');
      }
    },
    /** The first place for adventures beside the town. */
    async enterArea() {
      const { currentAreaId, worldId } = await game();
      const { areas } = await world(worldId);
      const { connectedAreas } = areas.find(({ id }: { id: string }) => id === currentAreaId);
      const { id } = areas.find((area: { id: string; type: string }) => area.type === 'adventure' && connectedAreas.includes(area.id));
      await action(`explore.enter ${id}`);
      await open();
    },
    /** Paints a picture or a video of the story and keeps it in the album. */
    async remember(kind: 'image' | 'video') {
      const { sessionId } = (await game()).adventure;
      await run(`$anify-adventure-${kind}`, { gm: true, characters: [] }, { id: `gm:media:${sessionId}:${kind}` });
      for (;;) {
        const { tasks } = await call('GET', `/engine/api/v1/adventure-media?adventure_session_id=${sessionId}`);
        const task = tasks.find((task: { kind: string; illustration?: boolean }) => task.kind === kind && !task.illustration);
        if (task?.status === 'completed') {
          await call('POST', `${engine}/player/media-bookmarks`, { active: await active(), sourceSessionId: sessionId, taskId: task.task_id, saved: true });
          return;
        }
        if (task?.status === 'failed') throw new Error(`The ${kind} failed: ${task.error}`);
        await sleep(200);
      }
    },
    async enterAsCompanion() {
      const { characters } = await call('GET', `${engine}/characters`);
      const { characters: people } = await world(homeWorldId);
      // Somebody whom this world does not have, where there is one.
      const { id } = characters.find(({ id }: { id: string }) => !people.some(({ characterId }: { characterId?: string }) => characterId === id)) ?? characters[0];
      await call('POST', `${engine}/player/adventure/enter`, { worldId: homeWorldId, characterId: id, language: 'zh' });
      await open();
    },
  };
}

/** The copies belong to the code and the world that made them. Any change there gives them another folder. */
const SOURCES = ['apps/engine/src', 'apps/engine/worker', 'apps/engine/prompts', 'apps/engine/tests/helpers',
  'apps/codex-shell/src', 'apps/codex-shell/tests/helpers', 'apps/studio/migrations', 'apps/studio/scripts', 'apps/studio/shared', 'apps/studio/worker', 'packages', 'rooms', 'worlds', 'characters', 'tools/local'];
function copiesFolder({ root, state, homeWorldId }: LocalContext): string {
  const hash = createHash('sha256').update(readFileSync(join(root, 'pnpm-lock.yaml'))).update(homeWorldId);
  for (const source of SOURCES.filter((folder) => existsSync(join(root, folder)))) {
    const files = readdirSync(join(root, source), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.parentPath.includes('node_modules') && !entry.name.includes('.test.'))
      .map((entry) => join(entry.parentPath, entry.name)).sort();
    for (const file of files) hash.update(file.slice(root.length)).update(readFileSync(file));
  }
  return join(dirname(state), 'states', hash.digest('hex').slice(0, 12));
}

/** Only the storage of the Workers. The accounts stay, so the browser stays signed in, and Codex fills its home again. */
const data = (state: string) => join(state, 'workers');
/** Copies share their blocks until one of them changes, where the file system can do that. */
const copy = (from: string, to: string) => cp(from, to, { recursive: true, mode: constants.COPYFILE_FICLONE });

export function createStates(context: LocalContext, restart: (change: () => Promise<void>) => Promise<void>) {
  const folder = copiesFolder(context);
  const kept = STATES.filter(({ live }) => !live);
  const log = `${folder}.log`;
  let current: string | null = null;
  let builder: ChildProcess | null = null;
  let last: Promise<unknown> = Promise.resolve();

  /** Makes the missing copies in the background, or waits for the process that already does. Ends with this process. */
  function prepare() {
    const running = builder?.exitCode === null && builder.signalCode === null;
    if (running || kept.every(({ id }) => existsSync(join(folder, id)))) return;
    mkdirSync(folder, { recursive: true });
    const output = openSync(log, 'a');
    builder = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '--disable-warning=DEP0169', fileURLToPath(import.meta.url), new URL(context.origins.web).port, folder],
      { stdio: ['ignore', output, output, 'ipc'] });
  }

  async function jump(id: string): Promise<string> {
    const state = STATES.find((state) => state.id === id)!;
    const source = join(folder, state.live?.from ?? id);
    prepare();
    while (!existsSync(source)) {
      if (builder!.exitCode) throw new Error(`The state ${id} could not be prepared. See ${log}`);
      // Again, when something has killed it.
      prepare();
      await sleep(100);
    }
    // Before anything stops, so that a failure leaves the running data as it is.
    const next = join(context.state, 'next');
    await rm(next, { recursive: true, force: true });
    await copy(source, next);
    await restart(async () => {
      await rm(data(context.state), { recursive: true, force: true });
      await rename(next, data(context.state));
    });
    await state.live?.play(await signIn(context));
    current = id;
    return `${state.path}${state.path.includes('?') ? '&' : '?'}__state=${id}`;
  }
  /** One after the other, because each one replaces everything. */
  const jumpNext = (id: string) => {
    const next = last.then(() => jump(id));
    last = next.catch(() => undefined);
    return next;
  };

  return {
    prepare,
    jump: jumpNext,
    /** Answers /__local/states and /__local/go. */
    async handle(request: IncomingMessage, response: ServerResponse) {
      const json = (status: number, body: unknown) =>
        void response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(body));
      const [, kind, id] = /^\/__local\/(states|go)(?:\/([a-z]+))?$/.exec(request.url!) ?? [];
      if (kind === 'states' && !id && request.method === 'GET') {
        return json(200, { states: STATES.map(({ id, title, path }) => ({ id, title, path })), current });
      }
      if (!STATES.some((state) => state.id === id) || request.method !== (kind === 'go' ? 'GET' : 'POST')) return json(404, { error: 'Not found' });
      try {
        const path = await jumpNext(id!);
        if (kind === 'go') response.writeHead(302, { Location: path, 'Cache-Control': 'no-store' }).end();
        else json(200, { path });
      } catch (error) {
        json(500, { error: (error as Error).message });
      }
    },
  };
}

/** Waits until no other process builds. The system frees the lock of a process that ends, however it ends. */
async function takeTurn(file: string) {
  const lock = new DatabaseSync(file);
  for (;;) {
    try {
      lock.exec('BEGIN EXCLUSIVE');
      return lock;
    } catch (error) {
      if (!(error as Error).message.includes('locked')) throw error;
      await sleep(100);
    }
  }
}

/** Plays from the last state that has a copy to the end. */
async function build(port: number, folder: string) {
  process.once('disconnect', () => process.exit());
  const states = dirname(folder);
  const lock = await takeTurn(join(states, 'lock'));
  const steps = STATES.filter(({ live }) => !live);
  const done = steps.findLastIndex(({ id }) => existsSync(join(folder, id)));
  if (done === steps.length - 1) process.exit();
  const freePort = () => new Promise<number>((resolve) => {
    const server = createServer().listen(0, 'localhost', () => { const { port } = server.address() as AddressInfo; server.close(() => resolve(port)); });
  });
  // Copies of other code, and what a build before this one left when it was stopped.
  for (const name of readdirSync(states)) if (name !== 'lock' && !name.startsWith(basename(folder))) {
    try { rmSync(join(states, name), { recursive: true, force: true }); } catch { /* The services of a killed build still write there. The next build removes it. */ }
  }
  mkdirSync(folder, { recursive: true });
  // Its own, because the services of a killed build outlive it for a while.
  const work = mkdtempSync(join(states, 'work-'));
  if (done >= 0) await copy(join(folder, steps[done]!.id), data(work));

  const { origins, ...rest } = createContext(port, work);
  const context = { ...rest, origins: { ...origins, api: `http://localhost:${await freePort()}`, ue: `http://localhost:${await freePort()}`, games: `http://127.0.0.1:${await freePort()}` } };
  const local = await startLocal(context, () => undefined, false);
  for (const { id, play } of steps.slice(done + 1)) {
    const started = performance.now();
    await play?.(await signIn(context));
    await local.restart(async () => {
      await copy(data(work), `${work}/copy`);
      await rename(`${work}/copy`, join(folder, id));
    });
    console.log(`${id} ${Math.round(performance.now() - started)} ms`);
  }
  await local.close();
  rmSync(work, { recursive: true, force: true });
  lock.close();
  process.exit();
}

if (import.meta.main) await build(Number(process.argv[2]), process.argv[3]!);
