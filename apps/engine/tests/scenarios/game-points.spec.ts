import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { generateKeyPair } from 'jose';
import type { CanonicalSaveRecord } from '../../worker/canonical-save.ts';
import workerHandler from '../../worker/index.ts';
import { explorationSave, explorationWorld, isolateIdentity } from '../helpers/game-points-fixture.ts';

const identity = await isolateIdentity();
const tokenA = await identity.token('account-a');
const tokenB = await identity.token('account-b');

const ORIGIN = 'https://games.test.invalid';
const UPLOAD = 'a'.repeat(32);
const POINT = { pointId: `game:${UPLOAD}`, kind: 'game', title: '测试小游戏', sha256: 'b'.repeat(64) };
const OTHER = { pointId: `game:${'c'.repeat(32)}`, kind: 'game', title: 'Other', sha256: 'd'.repeat(64) };
const entryUrl = ({ origin = ORIGIN, audience = 'player', upload = UPLOAD, launchId = '', epoch = '1', seconds = 3600, sha256 = POINT.sha256, file = 'index.html' } = {}) =>
  `${origin}/${audience}/${upload}.${launchId}.${epoch}.${Math.floor(Date.now() / 1000) + seconds}.${'S'.repeat(43)}/${sha256}/${file}`;

const requestWorker = async (path: string, init: RequestInit, env: Record<string, unknown>) =>
  workerHandler.fetch(new Request(`https://unit.test${path}`, init), env as never, { waitUntil: () => {}, passThroughOnException: () => {} } as never);

type Snapshot = { version: number; active: unknown; save: CanonicalSaveRecord | null; pending: unknown };

function fixture() {
  const states = new Map<string, Snapshot>([
    ['account-a', { version: 7, active: null, save: explorationSave('account-a'), pending: null }],
    ['account-b', { version: 3, active: null, save: explorationSave('account-b'), pending: null }],
  ]);
  const world = { json: explorationWorld() as string | null };
  const reads: string[] = [];
  const launches: Array<Record<string, string>> = [];
  const studio = {
    listPublished: async (): Promise<unknown> => [POINT, OTHER],
    launchPublished: async (input: Record<string, string>): Promise<unknown> => ({
      entryUrl: entryUrl({ upload: input.pointId.slice(5), launchId: input.launchId, sha256: input.sha256 }),
    }),
  };
  const env: Record<string, unknown> = {
    ENVIRONMENT: 'development',
    HOME_WORLD_ID: 'anthromyth',
    FIREBASE_PROJECT_ID: identity.projectId,
    CORS_ORIGIN: 'http://localhost:5174',
    GAME_ORIGIN: ORIGIN,
    WORLD_DATA: { get: async (key: string) => (key === 'worlds:anthromyth:published' ? world.json : null) },
    GAME_STUDIO: {
      // Any argument here would be an undeclared disclosure to Studio.
      listPublished: (...args: unknown[]) => { assert.deepEqual(args, []); return studio.listPublished(); },
      launchPublished: (...args: [Record<string, string>]) => {
        assert.equal(args.length, 1);
        launches.push(args[0]);
        return studio.launchPublished(args[0]);
      },
    },
    // Only the snapshot read exists, so any write or other read of player state fails the test.
    USER_STATE: { getByName: (uid: string) => ({ getSnapshotJson: async () => {
      reads.push(uid);
      return JSON.stringify(states.get(uid) ?? { version: 0, active: null, save: null, pending: null });
    } }) },
  };
  const send = async (path: string, init: RequestInit) => {
    const response = await requestWorker(path, init, env);
    const body = await response.json() as Record<string, unknown>;
    assert.equal(response.headers.get('Cache-Control'), 'no-store', `${path} ${response.status}`);
    return { status: response.status, body };
  };
  const list = (token: string | null = tokenA) =>
    send('/api/game-points', { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  const launch = (token: string | null = tokenA, body: unknown = { pointId: POINT.pointId }, headers: HeadersInit = {}) =>
    send('/api/game-points/launch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  return { env, world, states, studio, launches, reads, list, launch };
}

const refused = (status: number, error: string) => ({ status, body: { error } });

test('a player in a published town without Gaussian metadata sees public fields only and launches the matching package', async () => {
  const { list, launch, launches, states } = fixture();
  const before = structuredClone([...states]);
  assert.deepEqual(await list(), { status: 200, body: { points: [POINT, OTHER].map(({ pointId, kind, title }) => ({ pointId, kind, title })) } });
  const result = await launch(tokenA, { pointId: POINT.pointId }, { Cookie: 'session=secret', 'X-Uid': 'account-b' });
  assert.equal(result.status, 200);
  assert.deepEqual(Object.keys(result.body), ['entryUrl']);
  assert.match(String(result.body.entryUrl), new RegExp(`^${ORIGIN}/player/${UPLOAD}\\.${launches[0].launchId}\\.`));
  assert.deepEqual(Object.keys(launches[0]).sort(), ['launchId', 'pointId', 'sha256']);
  assert.equal(launches[0].sha256, POINT.sha256);
  assert.match(launches[0].launchId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  for (let index = 0; index < 5; index += 1) assert.equal((await list()).status, 200);
  assert.deepEqual([...states], before);
});

test('only the verified identity selects the player state', async () => {
  const { list, launch, states, reads } = fixture();
  states.get('account-b')!.save!.game.currentAreaId = 'forest';
  assert.equal((await launch(tokenA)).status, 200);
  assert.deepEqual([...new Set(reads)], ['account-a']);
  assert.deepEqual(await launch(tokenB), refused(409, 'not_exploring'));
  assert.deepEqual(await list(tokenB), refused(409, 'not_exploring'));
  // A state object that belongs to somebody else is refused even when it is otherwise valid.
  states.set('account-b', structuredClone(states.get('account-a')!));
  assert.deepEqual(await launch(tokenB), refused(409, 'not_exploring'));
});

test('every door of Engine tells a player without a verified email to verify it first, before any state is read', async () => {
  const { env, reads, launches } = fixture();
  const Authorization = `Bearer ${await identity.token('account-a', { emailVerified: false })}`;
  const task = '/api/v1/adventure-media/00000000-0000-4000-8000-000000000000';
  Object.assign(env, { ADVENTURE_MEDIA: {}, ANIFY_MEDIA_SIGNING_KEY: 's'.repeat(32) });
  for (const [method, path] of [
    ['GET', '/api/game-points'], ['POST', '/api/game-points/launch'], ['GET', '/api/v1/player/save'], ['POST', '/api/v1/player/action'],
    ['GET', '/api/v1/adventure-media?adventure_session_id=a'], ['GET', task], ['POST', `${task}/cancel`], ['POST', '/mcp'],
  ]) {
    const response = await requestWorker(path, { method, headers: { Authorization } }, env);
    assert.deepEqual([response.status, await response.json()], [403, { error: 'EMAIL_NOT_VERIFIED' }], path);
  }
  assert.deepEqual([reads, launches], [[], []]);
});

test('missing, forged, foreign, expired, nameless and synthetic identities never reach player state or Studio', async () => {
  const { env, list, launch, launches, reads } = fixture();
  const { privateKey } = await generateKeyPair('RS256');
  const tokens = [null, 'garbage', await identity.token('account-a', { key: privateKey }),
    await identity.token('account-a', { projectId: 'another-project' }), await identity.token('account-a', { expires: '-1m' }),
    await identity.token('')];
  for (const token of tokens) {
    assert.equal((await list(token)).status, 401);
    assert.equal((await launch(token)).status, 401);
  }
  // The switches that deployed Preview uses for synthetic identities.
  Object.assign(env, { ENVIRONMENT: 'preview', ANIFY_ENABLE_E2E_AUTH: '1', ANIFY_E2E_AUTH_TOKEN: 'local-e2e-token', ANIFY_E2E_AUTH_UID: 'account-a' });
  assert.deepEqual(await list('local-e2e-token'), refused(403, 'game_requires_firebase_auth'));
  assert.deepEqual(await launch('local-e2e-token'), refused(403, 'game_requires_firebase_auth'));
  assert.deepEqual([reads, launches], [[], []]);
});

test('a paused reality adventure permits games without changing its session or return town', async () => {
  const { list, launch, launches, states } = fixture();
  const state = states.get('account-a')!;
  const game = state.save!.game;
  game.currentAreaId = 'forest';
  game.resumeCheckpoint.stateNode = 'adventure.await_choice';
  game.adventure = { areaId: 'forest', returnTownAreaId: 'town', phase: 'active', gmThreadId: 'gm:old', sessionId: 'old' } as never;
  const before = structuredClone(state);
  assert.equal((await list()).status, 200);
  assert.equal((await launch()).status, 200);
  assert.deepEqual(state, before);
  for (const change of [
    (s: Snapshot) => { s.pending = { check_result: { adventure_session_id: 'old' } }; },
    (s: Snapshot) => { s.active = { worldId: 'other' }; },
    (s: Snapshot) => { s.save!.game.battleState = {} as never; },
    (s: Snapshot) => { s.save!.game.adventure!.returnTownAreaId = 'gone'; },
    (s: Snapshot) => { s.save!.game.adventure!.areaId = 'gone'; },
    (s: Snapshot) => { s.save!.game.adventure!.phase = 'opening'; },
    (s: Snapshot) => { s.save!.game.resumeCheckpoint.stateNode = 'adventure.ready'; },
    (s: Snapshot) => { s.save!.game.companion = {} as never; },
  ]) {
    const copy = structuredClone(before);
    change(copy);
    states.set('account-a', copy);
    assert.deepEqual(await list(), refused(409, 'not_exploring'));
    assert.deepEqual(await launch(), refused(409, 'not_exploring'));
  }
  assert.equal(launches.length, 1);
});

test('invalid reality states are refused', async () => {
  const cases: Record<string, (state: Snapshot) => void> = {
    'no save': (state) => { state.save = null; },
    'activity': (state) => { state.active = { worldId: 'painted-world' }; },
    'activity chosen but not opened': (state) => { state.active = 'world-2'; },
    'area outside the world': (state) => { state.save!.game.currentAreaId = 'nowhere'; },
    'adventure area': (state) => { state.save!.game.currentAreaId = 'forest'; },
    'activity slot': (state) => { Object.assign(state.save!, { slot: 'world-2' }); },
    'uninitialized profile': (state) => { state.save!.profile.isInitialized = false; },
    'another world': (state) => { state.save!.game.worldId = 'painted-world'; },
    'adventure before its opening': (state) => { state.save!.game.pendingAdventureOriginAreaId = 'town'; },
    'adventure opening': (state) => { state.save!.game.adventure = { phase: 'opening' } as never; },
    'active adventure': (state) => { state.save!.game.adventure = { phase: 'active' } as never; },
    'missing adventure field': (state) => { delete (state.save!.game as unknown as Record<string, unknown>).adventure; },
    battle: (state) => { state.save!.game.battleState = { turn: 1 } as never; },
    'unknown node': (state) => { state.save!.game.resumeCheckpoint.stateNode = 'slot.selected' as never; },
  };
  for (const [name, change] of Object.entries(cases)) {
    const { list, launch, launches, states } = fixture();
    change(states.get('account-a')!);
    assert.deepEqual(await list(), refused(409, 'not_exploring'), name);
    assert.deepEqual(await launch(), refused(409, 'not_exploring'), name);
    assert.equal(launches.length, 0, name);
  }
});

test('a town reclassified during directory lookup cannot authorize a launch', async () => {
  const { list, launch, launches, studio, world } = fixture();
  const { listPublished } = studio;
  studio.listPublished = async () => {
    const bundle = JSON.parse(world.json!);
    for (const language of ['en', 'zh']) bundle.locales[language].metadata.areas[0].type = 'adventure';
    world.json = JSON.stringify(bundle);
    return listPublished();
  };
  assert.deepEqual(await launch(), refused(409, 'state_changed'));
  assert.equal(launches.length, 0);
  assert.deepEqual(await list(), refused(409, 'not_exploring'));
  assert.deepEqual(await launch(), refused(409, 'not_exploring'));
});

test('the published world is read again for every request and after Studio answers', async () => {
  const { launch, launches, studio, world } = fixture();
  const { launchPublished } = studio;
  studio.launchPublished = async (input) => { world.json = null; return launchPublished(input); };
  assert.deepEqual(await launch(), refused(409, 'state_changed'));
  assert.deepEqual(await launch(), refused(409, 'not_exploring'));
  assert.equal(launches.length, 1);
});

test('a state change during either Studio call withholds the result', async () => {
  const { list, launch, launches, states, studio } = fixture();
  const state = states.get('account-a')!;
  const { listPublished, launchPublished } = studio;
  studio.listPublished = async () => { state.version += 1; return listPublished(); };
  assert.deepEqual(await list(), refused(409, 'state_changed'));
  assert.deepEqual(await launch(), refused(409, 'state_changed'));
  assert.equal(launches.length, 0);
  studio.listPublished = listPublished;
  studio.launchPublished = async (input) => { state.version += 1; return launchPublished(input); };
  assert.deepEqual(await launch(), refused(409, 'state_changed'));
  studio.launchPublished = async (input) => { state.active = 'world-2'; return launchPublished(input); };
  assert.deepEqual(await launch(), refused(409, 'state_changed'));
  state.active = null;
  // Leaving and returning to the same place in the meantime is still a change.
  studio.launchPublished = async (input) => { state.version += 2; return launchPublished(input); };
  assert.deepEqual(await launch(), refused(409, 'state_changed'));
});

test('overlapping and repeated launches are each authorized again', async () => {
  const { launch, launches, states, studio } = fixture();
  const { launchPublished } = studio;
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  studio.launchPublished = async (input) => {
    if (launches.length === 1) await held;
    return launchPublished(input);
  };
  const first = launch();
  while (launches.length === 0) await new Promise(setImmediate);
  assert.equal((await launch()).status, 200);
  states.get('account-a')!.version += 1;
  release();
  assert.deepEqual(await first, refused(409, 'state_changed'));
  assert.equal((await launch()).status, 200);
  assert.equal(new Set(launches.map(({ launchId }) => launchId)).size, 3);
  states.get('account-a')!.save!.game.adventure = {} as never;
  assert.deepEqual(await launch(), refused(409, 'not_exploring'));
});

test('revoked and unknown games are refused, also between listing and launch', async () => {
  const { list, launch, launches, studio } = fixture();
  assert.deepEqual(await launch(tokenA, { pointId: `game:${'e'.repeat(32)}` }), refused(404, 'game_not_found'));
  assert.equal(launches.length, 0);
  studio.launchPublished = async () => null;
  assert.deepEqual(await launch(), refused(404, 'game_not_found'));
  studio.listPublished = async () => [];
  assert.deepEqual(await list(), { status: 200, body: { points: [] } });
  assert.deepEqual(await launch(), refused(404, 'game_not_found'));
  assert.equal(launches.length, 1);
});

test('the launch body accepts exactly one point id', async () => {
  const { launch, launches } = fixture();
  const { pointId } = POINT;
  for (const body of ['', '{', 'null', '[]', `"${pointId}"`, {}, { pointId: 1 }, { pointId: 'game:A' }, { pointId: `${pointId}\n` },
    { pointId, uid: 'account-b' }, { pointId, sceneId: 'town' }, { pointId, sha256: POINT.sha256 }]) {
    assert.deepEqual(await launch(tokenA, body), refused(400, 'invalid_launch_request'), JSON.stringify(body));
  }
  assert.deepEqual(await launch(tokenA, { pointId }, { 'Content-Type': 'text/plain' }), refused(415, 'json_required'));
  assert.deepEqual(await launch(tokenA, { pointId, pad: 'x'.repeat(2000) }), refused(413, 'request_too_large'));
  assert.equal(launches.length, 0);
});

test('missing configuration and every invalid Studio answer fail closed without logging the URL', async (t) => {
  const logs = t.mock.method(console, 'error', () => {});
  const unavailable = refused(503, 'games_unavailable');
  for (const change of [{ GAME_STUDIO: undefined }, { GAME_ORIGIN: undefined }, { GAME_ORIGIN: 'http://games.test.invalid' }, { GAME_ORIGIN: `${ORIGIN}/` }]) {
    const { env, list, launch, reads } = fixture();
    Object.assign(env, change);
    assert.deepEqual(await list(), unavailable);
    assert.deepEqual(await launch(), unavailable);
    assert.equal(reads.length, 0);
  }
  const broken = fixture();
  broken.env.USER_STATE = { getByName: () => ({ getSnapshotJson: async () => { throw new Error('state down'); } }) };
  assert.deepEqual(await broken.launch(), unavailable);

  const { list, launch, launches, studio } = fixture();
  const { listPublished } = studio;
  for (const directory of [null, {}, [null], [POINT, POINT], [{ ...POINT, kind: 'adventure' }], [{ ...POINT, title: ' ' }],
    [{ ...POINT, pointId: 'riichi' }], [{ ...POINT, sha256: 'B'.repeat(64) }]]) {
    studio.listPublished = async () => directory;
    assert.deepEqual(await list(), unavailable, JSON.stringify(directory));
    assert.deepEqual(await launch(), unavailable, JSON.stringify(directory));
  }
  studio.listPublished = async () => { throw new Error('directory down'); };
  assert.deepEqual(await list(), unavailable);
  assert.equal(launches.length, 0);

  studio.listPublished = listPublished;
  const tickets: Record<string, (launchId: string) => unknown> = {
    'no answer': () => undefined,
    'no url': () => ({}),
    'not a string': () => ({ entryUrl: 1 }),
    'retired format': () => ({ entryUrl: `${ORIGIN}/p/${UPLOAD}.${Math.floor(Date.now() / 1000) + 600}.${'S'.repeat(43)}/${POINT.sha256}/index.html` }),
    ...Object.fromEntries(Object.entries({
      'author ticket': { audience: 'author' },
      'ticket of another launch': { launchId: crypto.randomUUID() },
      'another game': { upload: OTHER.pointId.slice(5) },
      'another package': { sha256: OTHER.sha256 },
      'another origin': { origin: 'https://evil.test.invalid' },
      'origin prefix': { origin: `${ORIGIN}.evil.invalid` },
      'origin as user info': { origin: `${ORIGIN}@evil.invalid` },
      'padded epoch': { epoch: '01' },
      'unpublished epoch': { epoch: '0' },
      'oversized epoch': { epoch: '1'.repeat(16) },
      expired: { seconds: -1 },
      'longer than an hour': { seconds: 3700 },
      'another file': { file: 'other.html' },
      query: { file: 'index.html?uid=1' },
      fragment: { file: 'index.html#x' },
      'trailing newline': { file: 'index.html\n' },
    }).map(([name, change]) => [name, (launchId: string) => ({ entryUrl: entryUrl({ launchId, ...change }) })])),
    'uppercase launch id': (launchId) => ({ entryUrl: entryUrl({ launchId: launchId.toUpperCase() }) }),
  };
  for (const [name, answer] of Object.entries(tickets)) {
    studio.launchPublished = async ({ launchId }) => answer(launchId);
    assert.deepEqual(await launch(), unavailable, name);
  }
  // A Studio clock up to a minute ahead still yields an acceptable new ticket.
  studio.launchPublished = async ({ launchId }) => ({ entryUrl: entryUrl({ launchId, seconds: 3650, epoch: '9'.repeat(15) }) });
  assert.equal((await launch()).status, 200);
  studio.launchPublished = async () => { throw new Error(entryUrl()); };
  assert.deepEqual(await launch(), unavailable);
  assert.doesNotMatch(JSON.stringify(logs.mock.calls.map((call) => call.arguments)), /\/player\/|games\.test|Bearer/);
});

test('a hanging Studio times out without affecting other routes', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { env, launch, launches, studio } = fixture();
  await launch(); // Warms the token verifier before timers are frozen.
  studio.launchPublished = () => new Promise(() => {});
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const hanging = launch();
    while (launches.length < 2) await new Promise(setImmediate);
    const health = await requestWorker('/health', {}, env);
    assert.equal(health.status, 200);
    mock.timers.tick(5_000);
    assert.deepEqual(await hanging, refused(503, 'games_unavailable'));
  } finally { mock.timers.reset(); }
});

test('the browser preflight is answered and nothing left this process', async () => {
  const { env } = fixture();
  const response = await requestWorker('/api/game-points/launch', {
    method: 'OPTIONS', headers: { Origin: 'http://localhost:5174' },
  }, env);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-origin'), 'http://localhost:5174');
  assert.deepEqual(identity.blocked, []);
});
