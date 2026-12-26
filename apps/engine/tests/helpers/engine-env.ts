import assert from 'node:assert/strict';
import type { WorldMetadata } from '../../src/types/world-metadata.ts';
import { handleRequest } from '../../worker/index.ts';
import { readUserState } from '../../worker/operation-store.ts';
import { isolateIdentity } from './game-points-fixture.ts';
import { promptDatabaseFixture, promptValues } from './prompt-fixture.ts';
import { userStateNamespace } from './user-state-fixture.ts';

// The Worker in this process on memory storage, for tests that reach into its bindings. A real token verifier reads a local key.
const identity = await isolateIdentity();
export const UID = 'e2e-user';
export const TOKEN = 'local-e2e-token';
export const ADMIN_TOKEN = await identity.token(UID);
export const PASSAGE = 'market-servants-passage';
export const WOLF = 'corrupted-forest-wolf';
export const CHECK = { action: 'Inspect the tracks', ability: 'INT(Investigation)', dc: 10, stakes: 'Find the trail.' };

export class MemoryKV {
  readonly values: Record<string, string>;
  constructor(values: Record<string, string>) { this.values = values; }
  async get(key: string): Promise<string | null> { return this.values[key] ?? null; }
  async put(key: string, value: string): Promise<void> { this.values[key] = value; }
  async list({ prefix = '' }: KVNamespaceListOptions) {
    return { keys: Object.keys(this.values).filter((name) => name.startsWith(prefix)).map((name) => ({ name })), list_complete: true };
  }
}

/** Every file contains its own name. */
export function memoryR2(...keys: string[]): R2Bucket {
  return { async get(key: string, options?: R2GetOptions) {
    if (!keys.includes(key)) return null;
    const bytes = new TextEncoder().encode(key);
    // Mirror R2: a forwarded Range header comes back resolved to offset and length, with an undefined suffix.
    const header = options?.range instanceof Headers ? options.range.get('range') : null;
    const bounds = header ? /^bytes=(\d*)-(\d*)$/.exec(header) : null;
    const start = !bounds ? 0 : bounds[1] ? Number(bounds[1]) : bytes.length - Number(bounds[2]);
    const end = bounds?.[1] && bounds[2] ? Number(bounds[2]) + 1 : bytes.length;
    return {
      body: new Response(bytes.slice(start, end)).body, size: bytes.length,
      range: bounds ? { offset: start, length: end - start, suffix: undefined } : undefined,
      writeHttpMetadata(headers: Headers) { headers.set('Content-Type', 'application/octet-stream'); },
    };
  } } as unknown as R2Bucket;
}

function memoryMediaNamespace() {
  const users = new Map<string, Map<string, any>>();
  return { getByName(uid: string) {
    if (!users.has(uid)) users.set(uid, new Map());
    const jobs = users.get(uid)!;
    return {
      async enqueue(kind: string, input: Record<string, any>) {
        // Like MediaJobs, fixed illustrations complete at once and fixed memories start rendering.
        const status = !input.fixed_asset ? 'queued' : input.illustration ? 'completed' : 'running';
        const job = { ...input, kind, task_id: crypto.randomUUID(), status, error: null, asset_key: null, created_at: Date.now(), updated_at: Date.now() };
        jobs.set(job.task_id, job);
        return job;
      },
      async get(id: string) { return jobs.get(id) ?? null; },
      async illustration(sessionId: string, operationId: string) {
        return [...jobs.values()].find((job) => job.adventure_session_id === sessionId && job.illustration?.operation_id === operationId) ?? null;
      },
      async recent(sessionId: string, limit: number) {
        return [...jobs.values()].filter((job) => job.adventure_session_id === sessionId).sort((a, b) => b.created_at - a.created_at).slice(0, limit);
      },
    };
  } };
}

export function anthromyth(): WorldMetadata {
  return {
    world: { id: 'anthromyth', name: 'Anthromyth', description: 'A compact test world.', version: '1.0.0', type: 'campaign', available: true, defaultCharacter: 'lynn_tale' },
    areas: [
      { id: 'town-market-bakery', name: 'Market Town', type: 'town', mapX: 0, mapY: 0, icon: 'town', dangerLevel: 1, connectedAreas: [PASSAGE], unlocked: true, shopItemIds: ['healing-potion'] },
      { id: 'aurora-crystal-healer', name: 'Healer Town', type: 'town', mapX: 2, mapY: 0, icon: 'town', dangerLevel: 1, connectedAreas: [PASSAGE], unlocked: true },
      { id: PASSAGE, name: 'Servants Passage', type: 'adventure', mapX: 1, mapY: 0, icon: 'forest', dangerLevel: 3, connectedAreas: ['town-market-bakery', 'aurora-crystal-healer'], encounterEnemyIds: [WOLF], unlocked: true },
    ],
    starterKit: { enabled: true, grants: [{ itemId: 'return-scroll', quantity: 100 }] },
    characters: [{
      id: 'lynn_tale', codexPluginId: 'anify-lynn', location: 'town-market-bakery', name: 'Lynn', description: 'Guide.', role: 'companion', baseFavorability: 50,
      attributes: { perception: 10, agility: 10, strength: 10, intelligence: 10, charisma: 10 },
    }],
    equipment: [{ id: 'iron-sword', name: 'Iron Sword', description: 'A reliable iron blade.', type: 'weapon', rarity: 'common', icon: '', level: 1, stats: [] }],
    items: [
      { id: 'return-scroll', name: 'Return Scroll', description: 'Return to town.', type: 'consumable', rarity: 'common', icon: 'scroll', stackable: true, maxStack: 100, price: 1 },
      { id: 'healing-potion', name: 'Healing Potion', description: 'Restores health.', type: 'consumable', rarity: 'common', icon: 'potion', stackable: true, maxStack: 99, price: 10,
        useAction: { target: 'self', conditions: [], effects: [{ type: 'heal', resource: 'hp', amount: 5 }] } },
    ],
    quests: [],
    enemies: [{
      id: WOLF, name: 'Wolf', description: 'A corrupted wolf.', level: 1, health: 20, abilities: [], drops: [], experience: 5, gold: 2,
      attributes: { perception: 8, agility: 8, strength: 6, intelligence: 2, charisma: 1 },
    }],
  };
}

export function createEnv({ world = anthromyth(), files, worldData }: { world?: WorldMetadata; files?: R2Bucket; worldData?: MemoryKV } = {}): Env {
  const locale = { metadata: world, campaigns: [{
    id: 'prologue', title: 'Prologue', summary: 'First steps.', worldview: '', presetStory: '', presetCharacters: [],
    tasks: [{ id: 'trace', title: 'Trace the trail', objective: 'Find its source.', locationAreaId: PASSAGE, completionFlagKey: 'track-source-identified' }],
  }] };
  return {
    ANIFY_MEDIA_ASSETS: files,
    GS_ASSETS: files,
    ANIFY_MEDIA_SIGNING_KEY: 'test-only-signing-key-with-32-characters',
    ADVENTURE_MEDIA: memoryMediaNamespace(),
    PROMPT_DB: promptDatabaseFixture(),
    WORLD_DATA: worldData ?? new MemoryKV({ ...promptValues, 'worlds:anthromyth:published': JSON.stringify({ schemaVersion: 1, worldId: 'anthromyth', revision: 1, locales: { en: locale, zh: locale } }) }),
    USER_STATE: userStateNamespace(),
    FIREBASE_PROJECT_ID: identity.projectId,
    CORS_ORIGIN: 'https://engine.test',
    ENVIRONMENT: 'development',
    ANIFY_ENABLE_E2E_AUTH: '1',
    ANIFY_E2E_AUTH_TOKEN: TOKEN,
    ANIFY_E2E_AUTH_UID: UID,
  } as unknown as Env;
}

/** One request to the Worker; `token: null` sends none, and a string body is sent as it is. */
export function send(env: Env, path: string, { method = 'GET', body, key, token = TOKEN, headers = {} }:
  { method?: string; body?: unknown; key?: string; token?: string | null; headers?: Record<string, string> } = {}): Promise<Response> {
  return handleRequest(new Request(new URL(path, 'https://engine.test'), {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json', ...(key ? { 'idempotency-key': key } : {}), ...headers },
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  }), env);
}

const answer = async (response: Response) => ({ status: response.status, body: await response.json() as any });

/** A request of the signed-in player, as Web makes it. */
export const player = async (env: Env, method: string, path: string, body?: unknown, key: string = crypto.randomUUID()) =>
  answer(await send(env, `/api/v1/player/${path}`, { method, body, key }));

export const saveEditor = (uid = UID) => `/api/v1/admin/players/${uid}/save`;
export function allowAdmin(env: Env, access: (input: string) => Promise<Response> = async () => new Response(null, { status: 204 })) {
  env.STUDIO_ADMIN_ACCESS = { fetch: access } as unknown as NonNullable<Env['STUDIO_ADMIN_ACCESS']>;
}
/** An admin edit, made against the current version unless the test gives another. */
export async function replaceSave(env: Env, record: unknown, { uid = UID, key = crypto.randomUUID() as string, expectedVersion }: { uid?: string; key?: string; expectedVersion?: number } = {}) {
  const version = expectedVersion ?? (await state(env, uid)).version;
  return answer(await send(env, saveEditor(uid), { method: 'PUT', token: ADMIN_TOKEN, key, body: { record, expectedVersion: version } }));
}

export const state = (env: Env, uid = UID) => readUserState(env.USER_STATE, uid);

async function mcp(env: Env, name: string, args: Record<string, unknown>, run?: string, thread?: string) {
  if (name === 'roll_check') {
    const { save } = await state(env);
    args = { adventure_session_id: save?.game.adventure?.sessionId, revision: save?.game.resumeCheckpoint.revision, ...args };
  }
  const response = await send(env, '/mcp', {
    method: 'POST', body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
    headers: { ...(run ? { 'x-anify-operation-id': run } : {}), ...(thread ? { 'x-anify-gm-thread-id': thread } : {}) },
  });
  assert.equal(response.status, 200);
  const text = await response.text();
  assert.doesNotMatch(text, /@anify-prompt:/, 'every instruction is sent as its text, not as a reference');
  const { error, result } = JSON.parse(text);
  // Codex clients that consume only text content receive the same answer.
  if (result) assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
  return { error: error ?? (result.isError ? result.structuredContent.error : undefined), result: result?.structuredContent };
}

/**
 * One tool call; `roll_check` gets the current session and revision unless the test gives others.
 * `run` is the operation ID of a Shell run and `thread` its GM thread; a native client has neither.
 */
export async function tool(env: Env, name: string, args: Record<string, unknown> = {}, run?: string, thread?: string): Promise<any> {
  const { error, result } = await mcp(env, name, args, run, thread);
  if (error) throw new Error(error.message);
  return result;
}

/** A tool call that must be refused; returns the error. */
export async function refusal(env: Env, name: string, args: Record<string, unknown>, run?: string, thread?: string): Promise<any> {
  const { error } = await mcp(env, name, args, run, thread);
  assert.ok(error, `${name} must be refused`);
  return error;
}

export const scene = (extra: object = {}) => ({ type: 'adventure', narrative: 'The trail leads onward.', choices: ['Follow', 'Inspect', 'Wait'], ...extra });
export const commit = (env: Env, operation_id: string, extra: object = {}, run?: string, thread?: string) =>
  tool(env, 'anify_apply_gm_resolution', { operation_id, resolution: scene(extra) }, run, thread);
export const refuseCommit = (env: Env, operation_id: string, extra: object = {}, run?: string, thread?: string) =>
  refusal(env, 'anify_apply_gm_resolution', { operation_id, resolution: scene(extra) }, run, thread);

export const createSave = (env: Env) => tool(env, 'anify_save_initialize', { operation_id: 'create-save', name: 'Mira', profession: 'Ranger', gender: 'Female' });
export const start = (env: Env, args: Record<string, unknown> = {}, run?: string, thread?: string) =>
  tool(env, 'anify_start_adventure', { operation_id: run ?? 'opening', session_intent: 'new', area_id: PASSAGE, ...args }, run, thread);
export const resume = (env: Env, run?: string, thread?: string) =>
  tool(env, 'anify_start_adventure', { operation_id: run ?? crypto.randomUUID(), session_intent: 'resume' }, run, thread);

/** A new save whose adventure has its opening and waits for the player's first choice. */
export async function openAdventure(env: Env, gm_thread_id?: string) {
  await createSave(env);
  await start(env, gm_thread_id ? { gm_thread_id } : {});
  await commit(env, 'opening', { narrative: 'Mist gathers around the crystal grove.' });
  return (await state(env)).save!;
}
