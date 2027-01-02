import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isolatedDocumentsPlugin, ueOrigins } from '../scripts/explore-ue-vite.ts';
import { parseSceneMessage, type HostToScene } from '../src/explore-ue/bridge.ts';
import { isLoginPath, parseUeSceneUrl, apartmentIssue } from '../src/explore-ue/config.ts';
import { connectScene, type SceneError } from '../src/explore-ue/connect.ts';

const ORIGIN = 'http://127.0.0.1:19178';
const SETTINGS = { yaw: 1, pitch: 1, fov: 78, invertX: false, invertY: false, walk: false, quality: 0 as const, fps: 120 as const, vsync: true };
const WORLDS = { pointId: 'adventure:worlds', kind: 'adventure' as const, title: '绘画冒险' };

function setup(anchorId: string | null = null, played?: () => void) {
  const hostWindow = new EventTarget();
  const contentWindow = {};
  const frame = Object.assign(new EventTarget(), { contentWindow }) as unknown as HTMLIFrameElement;
  const events: string[] = [];
  const failures: SceneError[] = [];
  const connection = connectScene({
    frame,
    hostWindow: hostWindow as unknown as Window,
    sceneOrigin: ORIGIN,
    anchorId,
    settings: SETTINGS,
    onPlayable: () => { events.push('playable'); played?.(); },
    onActivate: (pointId) => events.push(`activate ${pointId}`),
    onAnchor: (id) => events.push(`anchor ${id}`),
    onDevice: (device) => events.push(`device ${device}`),
    onPrompt: ({ text, x, y }) => events.push(`prompt ${text} ${x} ${y}`),
    onButton: (key) => events.push(`button ${key}`),
    onMenu: () => events.push('menu'),
    onList: (kind) => events.push(`list ${kind}`),
    onSeated: () => events.push('seated'),
    onFail: (error) => failures.push(error),
  });
  const channels: MessageChannel[] = [];
  const ready = (patch: Record<string, unknown> = {}) => {
    const channel = new MessageChannel();
    channels.push(channel);
    const received: HostToScene[] = [];
    channel.port1.onmessage = ({ data }) => received.push(data as HostToScene);
    hostWindow.dispatchEvent(Object.assign(new Event('message'), {
      data: { type: 'anify.scene.ready', v: 1 }, origin: ORIGIN, source: contentWindow, ports: [channel.port2], ...patch,
    }));
    return { port: channel.port1, received };
  };
  return {
    connection, events, failures, frame, ready,
    close: () => { connection.dispose(); channels.forEach(({ port1, port2 }) => { port1.close(); port2.close(); }); },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

test('accepts ready only from the exact frame, origin, version and one port', async () => {
  const scene = setup();
  const rejected = [
    scene.ready({ origin: 'http://127.0.0.1:19179' }),
    scene.ready({ source: {} }),
    scene.ready({ source: null }),
    scene.ready({ ports: [] }),
    scene.ready({ data: { type: 'anify.scene.ready', v: 2 } }),
    scene.ready({ data: { type: 'anify.scene.ready', v: 1, uid: 'x' } }),
  ];
  await settle();
  assert.deepEqual(rejected.map(({ received }) => received), [[], [], [], [], [], []]);
  const { received } = scene.ready();
  await settle();
  assert.deepEqual(received, [{ type: 'anify.scene.start', v: 1, points: [], anchorId: null }, { type: 'anify.scene.insets', v: 1, top: 0 }, { type: 'anify.scene.language', v: 1, language: 'en' }, { type: 'anify.scene.settings', v: 1, settings: SETTINGS }]);
  scene.ready();
  assert.deepEqual(scene.failures, ['protocol']);
  scene.close();
});

test('sends display points, the stored anchor and each change of the pause, the inset, the language and the sound once', async () => {
  const scene = setup('balcony');
  scene.connection.setPoints([WORLDS]);
  scene.connection.setPaused(true);
  scene.connection.setInsetTop(62);
  scene.connection.setLanguage('zh');
  scene.connection.setSound(true);
  const { received } = scene.ready();
  scene.connection.setInsetTop(62);
  scene.connection.setPaused(true);
  scene.connection.setPaused(false);
  scene.connection.setInsetTop(122);
  scene.connection.setLanguage('zh');
  scene.connection.setLanguage('en');
  scene.connection.setSound(true);
  scene.connection.setSound(false);
  scene.connection.setPoints([...Array.from({ length: 520 }, (_, i) => ({ kind: 'game' as const, title: 'Game', pointId: String(i) })), WORLDS]);
  await settle();
  assert.deepEqual(received.slice(0, 10), [
    { type: 'anify.scene.start', v: 1, points: [WORLDS], anchorId: 'balcony' },
    { type: 'anify.scene.insets', v: 1, top: 62 },
    { type: 'anify.scene.language', v: 1, language: 'zh' },
    { type: 'anify.scene.settings', v: 1, settings: SETTINGS },
    { type: 'anify.scene.sound', v: 1, on: true },
    { type: 'anify.scene.pause', v: 1 },
    { type: 'anify.scene.resume', v: 1 },
    { type: 'anify.scene.insets', v: 1, top: 122 },
    { type: 'anify.scene.language', v: 1, language: 'en' },
    { type: 'anify.scene.sound', v: 1, on: false },
  ]);
  assert.equal((received[10] as { points: unknown[] }).points.length, 512);
  assert.deepEqual((received[10] as { points: unknown[] }).points.at(-1), WORLDS);
  scene.close();
});

test('forwards activation only for a listed point while the scene is running', async () => {
  const scene = setup();
  const game = 'game:' + 'a'.repeat(32);
  scene.connection.setPoints([WORLDS, { kind: 'game', pointId: game, title: 'Game' }]);
  const { port } = scene.ready();
  const activate = (pointId: string) => port.postMessage({ type: 'anify.scene.activate', v: 1, pointId });
  port.postMessage({ type: 'anify.scene.playable', v: 1 });
  port.postMessage({ type: 'anify.scene.anchor', v: 1, anchorId: 'sofa' });
  activate('game:unlisted');
  activate(game);
  activate(WORLDS.pointId);
  await settle();
  scene.connection.setPaused(true);
  activate(WORLDS.pointId);
  await settle();
  assert.deepEqual(scene.events, ['playable', 'anchor sofa', `activate ${game}`, 'activate adventure:worlds']);
  scene.connection.dispose();
  activate(WORLDS.pointId);
  await settle();
  assert.equal(scene.events.length, 4);
  assert.deepEqual(scene.failures, []);
  scene.close();
});

test('passes on the controls of the page, and what the player asks for while nothing covers the scene', async () => {
  const scene = setup();
  const { port, received } = scene.ready();
  scene.connection.move(0.6, 0.8);
  scene.connection.look(-4, 2);
  scene.connection.press('jump', true);
  scene.connection.go('stand');
  scene.connection.setSettings({ ...SETTINGS, fov: 90 });
  const say = (type: string, body = {}) => port.postMessage({ type: `anify.scene.${type}`, v: 1, ...body });
  say('device', { device: 'touch' });
  say('prompt', { text: 'Sit down', x: 0.5, y: 0.25 });
  say('prompt', { text: null, x: 0, y: 0 });
  say('menu');
  say('list', { kind: 'room' });
  await settle();
  scene.connection.setPaused(true);
  say('menu');
  say('list', { kind: 'game' });
  say('seated');
  say('button', { key: 'back' });
  await settle();
  assert.deepEqual(scene.events, ['device touch', 'prompt Sit down 0.5 0.25', 'prompt null 0 0', 'menu', 'list room', 'seated', 'button back']);
  assert.deepEqual(received.slice(4, -1), [
    { type: 'anify.scene.move', v: 1, x: 0.6, y: 0.8 },
    { type: 'anify.scene.look', v: 1, x: -4, y: 2 },
    { type: 'anify.scene.press', v: 1, key: 'jump', down: true },
    { type: 'anify.scene.stand', v: 1 },
    { type: 'anify.scene.settings', v: 1, settings: { ...SETTINGS, fov: 90 } },
  ]);
  scene.close();
});

test('has the scene use its door to a room', async () => {
  const scene = setup();
  const { received } = scene.ready();
  scene.connection.useDoor('room:draft:pink-room');
  await settle();
  assert.deepEqual(received.slice(4), [{ type: 'anify.scene.open', v: 1, pointId: 'room:draft:pink-room' }]);
  scene.connection.dispose();
  scene.close();
});

test('hands the model of a room over to the running scene only', async () => {
  const scene = setup();
  const { received } = scene.ready();
  const room = { pointId: 'room:pink-room', spawn: { position: [0, 0, 1] as [number, number, number], yaw: 90 }, noCollision: ['rug'] };
  const model = new Uint8Array([1, 2, 3]).buffer;
  scene.connection.openRoom({ ...room, model });
  assert.equal(model.byteLength, 0);
  scene.connection.openRoom({ ...room, model: null });
  await settle();
  assert.deepEqual(received.slice(4), [
    { type: 'anify.scene.room', v: 1, ...room, model: new Uint8Array([1, 2, 3]).buffer },
    { type: 'anify.scene.room', v: 1, ...room, model: null },
  ]);
  scene.connection.dispose();
  scene.connection.openRoom({ ...room, model: null });
  await settle();
  assert.equal(received.length, 6);
  scene.close();
});

test('seats the player at the table of a game until the game ends', async () => {
  const scene = setup();
  scene.connection.setPoints([WORLDS]);
  const { port, received } = scene.ready();
  const heard: unknown[] = [];
  const table = { pointId: 'game:1', model: new ArrayBuffer(4), seats: [{ name: 'East' }], ready: false };
  const leave = scene.connection.openTable({ ...table, onReady: (ok) => heard.push(ok), onPick: (id) => heard.push(id), onButton: (key) => heard.push(key), onLeave: () => heard.push('leave') });
  const show = { ms: 200, objects: [{ id: 'a', piece: 'x', at: [0, 0, 0] as [number, number, number], touch: true as const }], seats: [{}] };
  scene.connection.show({ ...show, status: 'not for the scene', choices: [] });
  scene.connection.show({ ...show, status: '', choices: [], panel: { title: 'Result' } });
  const say = (type: string, body = {}) => port.postMessage({ type: `anify.scene.${type}`, v: 1, ...body });
  say('staged', { ok: true });
  say('staged', { ok: 'yes' });
  say('pick', { id: 'a' });
  say('activate', { pointId: WORLDS.pointId });
  say('leave');
  await settle();
  // Whatever was on its way when the page covered the table is dropped.
  scene.connection.setPaused(true);
  say('pick', { id: 'late' });
  // The question before leaving still hears the gamepad.
  say('button', { key: 'press' });
  say('button', { key: 'other' });
  await settle();
  leave();
  say('leave');
  await settle();
  assert.deepEqual([heard, scene.events], [[true, 'a', 'leave', 'press'], []]);
  // After the start, the insets, the language and the settings.
  assert.deepEqual(received.slice(4), [
    { type: 'anify.scene.stage', v: 1, pointId: table.pointId, model: table.model, seats: table.seats },
    { type: 'anify.scene.show', v: 1, ...show },
    { type: 'anify.scene.show', v: 1, ...show, objects: [{ id: 'a', piece: 'x', at: [0, 0, 0] }] }, { type: 'anify.scene.pause', v: 1 }, { type: 'anify.scene.leave', v: 1 },
  ]);
  scene.close();
});

test('ends once on a reported failure, a second document or a flood', async () => {
  const reported = setup();
  reported.ready().port.postMessage({ type: 'anify.scene.failed', v: 1, code: 'gpu-lost' });
  const navigated = setup();
  navigated.frame.dispatchEvent(new Event('load'));
  navigated.frame.dispatchEvent(new Event('load'));
  navigated.frame.dispatchEvent(new Event('load'));
  const flooded = setup();
  const { port } = flooded.ready();
  for (let index = 0; index < 240; index += 1) port.postMessage({ type: 'anify.scene.playable', v: 1 });
  await settle();
  assert.deepEqual([reported.failures, navigated.failures, flooded.failures], [['gpu-lost'], ['navigation'], ['protocol']]);
  [reported, navigated, flooded].forEach(({ close }) => close());
});

test('times out when the page never announces itself', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const scene = setup();
  t.mock.timers.tick(30_000);
  assert.deepEqual(scene.failures, ['timeout']);
  scene.close();
});

test('a connected scene must produce a frame before the second deadline', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const scene = setup();
  t.mock.timers.tick(29_000);
  scene.ready();
  t.mock.timers.tick(179_999);
  assert.deepEqual(scene.failures, []);
  t.mock.timers.tick(1);
  assert.deepEqual(scene.failures, ['first-frame-timeout']);
  scene.close();
});

test('a playable or discarded scene cancels its first frame deadline', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let signal!: () => void;
  const playable = new Promise<void>(resolve => { signal = resolve; });
  const scene = setup(null, signal);
  const discarded = setup();
  discarded.ready();
  discarded.close();
  scene.ready().port.postMessage({ type: 'anify.scene.playable', v: 1 });
  await playable;
  t.mock.timers.tick(200_000);
  assert.deepEqual([...scene.failures, ...discarded.failures], []);
  scene.close();
});

test('ignores scene messages with extra keys or unknown values', () => {
  for (const value of [
    null, 'anify.scene.playable', { type: 'anify.scene.playable', v: 1, uid: 'x' }, { type: 'anify.scene.activate', v: 1 },
    { type: 'anify.scene.activate', v: 1, pointId: 1 }, { type: 'anify.scene.anchor', v: 1, anchorId: '../x' },
    { type: 'anify.scene.failed', v: 1, code: 'other' }, { type: 'anify.scene.unknown', v: 1 },
    { type: 'anify.scene.menu', v: 1, open: true }, { type: 'anify.scene.list', v: 1, kind: 'adventure' }, { type: 'anify.scene.device', v: 1, device: 'pen' },
    { type: 'anify.scene.prompt', v: 1, text: 'Sit', x: '0', y: 0 }, { type: 'anify.scene.prompt', v: 1, text: 'Sit', x: 0, y: NaN },
  ]) assert.equal(parseSceneMessage(value), null);
});

test('one exact apartment URL or a clear unavailable state', () => {
  const url = 'https://scene.test/';
  assert.equal(parseUeSceneUrl(url), url);
  assert.equal(parseUeSceneUrl(''), undefined);
  assert.equal(apartmentIssue(undefined, ORIGIN, false, false), 'unconfigured');
  assert.equal(apartmentIssue(url, ORIGIN, true, false), 'unsupported');
  assert.equal(apartmentIssue(url, ORIGIN, false, true), 'isolation');
  assert.equal(apartmentIssue(url, 'https://scene.test', true, true), 'isolation');
  assert.equal(apartmentIssue(url, ORIGIN, true, true), null);
  for (const value of ['town=https://x.example/', 'http://example.com/', 'https://ue.example', 'https://u:p@ue.example/', 'javascript:alert(1)', 'https://x.example/,https://y.example/']) {
    assert.throws(() => parseUeSceneUrl(value), /Invalid VITE_UE_SCENE_URL/);
  }
});

test('isolates every document except the login pages', () => {
  assert.deepEqual(['/login', '/login/', '/register', '/loginx', '/', '/authorize'].map(isLoginPath), [true, true, true, false, false, false]);
  const files: { fileName: string; source: string }[] = [];
  const build = (scenes?: string) => {
    const { generateBundle } = isolatedDocumentsPlugin(scenes, 'http://127.0.0.1:8790');
    (generateBundle as undefined | (() => void))?.call({ emitFile: (file: { fileName: string; source: string }) => files.push(file) } as never);
  };
  build();
  assert.doesNotMatch(files.pop()!.source, /Cross-Origin/);
  build(`${ORIGIN}/index.html`);
  assert.equal(files[0].fileName, '_headers');
  assert.match(files[0].source, /^\/\*\n {2}Cross-Origin-Opener-Policy: same-origin\n {2}Cross-Origin-Embedder-Policy: require-corp\n {2}Content-Security-Policy: frame-src http:\/\/127\.0\.0\.1:8790 http:\/\/127\.0\.0\.1:19178; frame-ancestors 'none'\n\/login\n {2}! Cross-Origin-Opener-Policy\n/);
  assert.deepEqual(ueOrigins(`${ORIGIN}/a`), [ORIGIN]);
});

import { remaining } from '../src/explore-ue/timing.ts';

test('scene milestones are bounded and do not count as playable', async () => {
  const p = { type: 'anify.scene.progress', v: 1, tier: 'forward', cover: 'level', bound: true, frame: false };
  assert.deepEqual(parseSceneMessage(p), p);
  for (const patch of [{ tier: 'private' }, { cover: 'url' }, { frame: 1 }, { id: 'extra' }]) {
    assert.equal(parseSceneMessage({ ...p, ...patch }), null);
  }
  const scene = setup();
  scene.ready().port.postMessage(p);
  await settle();
  assert.deepEqual(scene.events, []);
  scene.close();
});

test('remaining time needs comparable successful starts and expires', () => {
  assert.equal(remaining([], 0), null);
  assert.equal(remaining([10, 100], 0), null);
  assert.equal(remaining([71, 79, 74], 10), 2);
  assert.equal(remaining([71, 79, 74], 30), 1);
  assert.equal(remaining([71, 79, 74], 80), null);
});
