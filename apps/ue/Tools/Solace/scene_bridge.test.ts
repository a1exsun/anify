// node --test Tools/Solace/scene_bridge.test.ts
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {afterEach, beforeEach, test} from 'node:test';
import {URL} from 'node:url';

type Point = {pointId: string; kind: string; title: string};
type Message = {type: string; v: number; [field: string]: unknown};
type Canvas = {
  focuses: number; focus(): void; cancelled: number; cancelSolaceTouches(): void; setSolaceTop?(top: number): void;
  solaceScene?: {bind(memory: SharedArrayBuffer, state: number, text: number, size: number): void; activate(id: string): boolean;
    take(memory: SharedArrayBuffer, plan: number, planSize: number, model: number, modelSize: number): boolean;
    staged(ok: boolean): void; menu(open: boolean): void; pick(id: string): void; button(key: string): void; leave(): boolean};
};
type Bridge = {
  connect(canvas: Canvas): Promise<boolean>;
  encodeScene(points: Point[], anchorId: string): Uint8Array;
  parseHostMessage(data: unknown): {points: Point[]; anchorId: string} | null;
};
type Page = {
  ready: [Message, string, [MessagePort]][]; body: {dataset: Record<string, string>}; focused: boolean; canvas: Canvas; mutate?(): void;
  window: EventTarget & {
    Module: {ueAudioContext?: unknown; ueWebExitingLock?: boolean};
    restartPage(reason: string, detail: object): unknown; ueOnWebGPUDeviceLost(): void;
  };
};
// The browser globals the bridge reads, replaced by the stubs below.
declare global {
  var window: Page['window'];
  var location: {ancestorOrigins?: string[]};
  var document: {pointerLockElement: unknown};
  var gpuFallbackKey: string;
}

const source = new URL('../../Build/Wasm/Template/scene-bridge.js', import.meta.url);
const {connect, encodeScene, parseHostMessage} =
  await import('data:text/javascript;base64,' + readFileSync(source).toString('base64')) as Bridge;

const HOST = 'http://localhost:5178';
const GAME = 'game:0123456789abcdef0123456789abcdef';
const adventure = {pointId: 'adventure:worlds', kind: 'adventure', title: '绘画冒险'};
const game = {pointId: GAME, kind: 'game', title: '星海'};
const pink = {pointId: 'room:pink-room', kind: 'room', title: '粉色房间'};
const start = (points: object[] = [adventure, game], anchorId: unknown = null) => ({type: 'anify.scene.start', v: 1, points, anchorId});
const settle = () => new Promise(resolve => setTimeout(resolve, 20));

let page: Page;
afterEach(() => page.window.dispatchEvent(new Event('pagehide')));
beforeEach(() => {
  const ready: Page['ready'] = [];
  const body = {dataset: {}};
  const window = new EventTarget() as Page['window'];
  Object.assign(window, {
    parent: {postMessage: (...args: Page['ready'][number]) => ready.push(args)}, focus() {}, Module: {}, restartPage() { throw Error('reload'); },
  });
  page = {ready, window, body, focused: false, canvas: {focuses: 0, focus() { this.focuses++; }, cancelled: 0, cancelSolaceTouches() { this.cancelled++; }}};
  Object.assign(globalThis, {
    window, location: {ancestorOrigins: [HOST]},
    document: {body, hasFocus: () => page.focused, readyState: 'complete', referrer: '', hidden: false, pointerLockElement: null,
      exitPointerLock(this: {pointerLockElement: unknown}) { this.pointerLockElement = null; }},
    fetch: async () => ({json: async () => ({origins: [HOST]})}),
    MutationObserver: class { constructor(run: () => void) { page.mutate = run; } observe() {} },
  });
});

async function open() {
  assert.equal(await connect(page.canvas), true);
  const [message, origin, [port]] = page.ready[0]!;
  assert.deepEqual([message, origin], [{type: 'anify.scene.ready', v: 1}, HOST]);
  const inbox: Message[] = [], progress: Message[] = [];
  port.onmessage = ({data}: MessageEvent) => (data.type === 'anify.scene.progress' ? progress : inbox).push(data);
  const memory = new SharedArrayBuffer(40000), state = new Int32Array(memory, 0, 5);
  const read = () => {
    const text = new TextDecoder().decode(new Uint8Array(memory, 20, state[1]).slice());
    state[1] = 0;
    return text;
  };
  return {port, inbox, progress, memory, state, read, scene: page.canvas.solaceScene!,
    /** What UE does each frame: its kind, JSON and the size of its model. */
    take() {
      const [planSize, modelSize] = [state[2]!, state[3]!];
      if (!planSize) return null;
      assert.equal(page.canvas.solaceScene!.take(memory, 33000, planSize, 34000, modelSize), true);
      const [kind, json] = new TextDecoder().decode(new Uint8Array(memory, 33000, planSize).slice()).split('\n');
      return [kind, JSON.parse(json!), modelSize];
    },
    bind() { page.canvas.solaceScene!.bind(memory, 0, 20, 32768); },
    async say(data: Message) { port.postMessage(data); await settle(); }};
}

test('only the exact parent origin from the build is trusted', async () => {
  for (const origin of ['http://localhost:5179', 'http://127.0.0.1:5178', 'https://localhost:5178', 'null', undefined]) {
    location.ancestorOrigins = origin ? [origin] : undefined;
    assert.equal(await connect(page.canvas), false);
  }
  location.ancestorOrigins = [HOST];
  globalThis.fetch = async () => { throw Error('missing'); };
  assert.equal(await connect(page.canvas), false);
  assert.equal(page.ready.length, 0);
  const shipped = JSON.parse(readFileSync(new URL('./scene-hosts.json', source), 'utf8'));
  assert.deepEqual(shipped, {origins: []});
});

test('host messages are refused as a whole when any field is off contract', () => {
  assert.deepEqual(parseHostMessage(start())!.points.map(p => p.pointId), ['adventure:worlds', GAME]);
  assert.equal(parseHostMessage(start([], 'Not An Anchor'))!.anchorId, '');
  assert.equal(parseHostMessage(start([], 'solace:park'))!.anchorId, 'solace:park');
  for (const bad of [
    null, 'anify.scene.pause', {type: 'anify.scene.pause'}, {type: 'anify.scene.pause', v: 2},
    {type: 'anify.scene.pause', v: 1, token: 'x'}, {type: 'anify.scene.constructor', v: 1},
    {type: 'anify.scene.sound', v: 1}, {type: 'anify.scene.sound', v: 1, on: 1},
    {...start(), save: {}}, start([game, game]), start([{...game, token: 'x'}]), start([{...game, kind: 'adventure'}]),
    start([{...game, pointId: 'game:XYZ'}]), start([{...game, title: ' \n '}]), start([], 5),
    start(Array.from({length: 513}, (_, i) => ({...game, pointId: 'game:' + String(i).padStart(32, '0')}))),
  ]) assert.equal(parseHostMessage(bad), null);
});

test('titles cannot forge records and the largest list fits the mailbox', () => {
  const [point] = parseHostMessage(start([{...game, title: 'a\nadventure:worlds\tb\u0000c'}]))!.points;
  assert.equal(point!.title, 'a adventure:worlds b c');
  const points = Array.from({length: 512}, (_, i) => ({...game, pointId: 'game:' + String(i).padStart(32, '0'), title: '😀'.repeat(200)}));
  assert.ok(encodeScene(parseHostMessage(start(points))!.points, 'a'.repeat(64)).length <= 196608);
});

test('start comes first and once, lists queue until UE reads them', async () => {
  const p = await open();
  await p.say({type: 'anify.scene.points', v: 1, points: [game]});
  await p.say(start([adventure], 'solace:park'));
  await p.say(start([game]));
  p.bind();
  assert.equal(p.read(), 'solace:park\nadventure:worlds\t绘画冒险\n');
  await p.say({type: 'anify.scene.points', v: 1, points: [game]});
  await p.say({type: 'anify.scene.points', v: 1, points: []});
  assert.equal(p.read(), `\n${GAME}\t星海\n`);
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(p.read(), '\n');
  p.port.close();
});

test('a fetched room reaches UE whole, the latest one wins, and a failed or oversized download arrives empty', async () => {
  const p = await open();
  await p.say(start([pink]));
  const spawn = {position: [0, 0, 1], yaw: 90}, plan = {pointId: pink.pointId, spawn, noCollision: ['rug']};
  const room = (model: unknown, extra = {}) => ({type: 'anify.scene.room', v: 1, ...plan, model, ...extra});
  await p.say(room(new ArrayBuffer(8)));
  assert.equal(p.state[2], 0); // UE has not bound its memory
  p.bind();
  await p.say(room(new ArrayBuffer(8)));
  const [oldPlan, oldModel] = [p.state[2]!, p.state[3]!];
  await p.say(room(Uint8Array.of(1, 2, 3).buffer));
  const [planSize, modelSize] = [p.state[2]!, p.state[3]!];
  assert.equal(p.scene.take(p.memory, 33000, oldPlan, 34000, oldModel), false);
  await p.say({type: 'anify.scene.pause', v: 1});
  assert.equal(p.state[2], 0); // a room waits for the end of a pause
  await p.say({type: 'anify.scene.resume', v: 1});
  assert.equal(p.state[2], planSize);
  assert.deepEqual(p.take(), ['room', plan, 3]);
  assert.deepEqual([...new Uint8Array(p.memory, 34000, modelSize)], [1, 2, 3]);
  assert.equal(p.state[2], 0);
  for (const model of [null, new ArrayBuffer(3 * 1024 * 1024 + 1)]) {
    await p.say(room(model));
    assert.deepEqual([p.state[2], p.state[3]], [planSize, 0]);
  }
  const draft = {...pink, pointId: 'room:draft:pink-room'}; // a trial of a draft stands beside the published room
  assert.equal(parseHostMessage(start([pink, draft], draft.pointId))?.anchorId, draft.pointId);
  assert.ok(parseHostMessage(room(null, {pointId: draft.pointId})));
  for (const bad of [room('glb'), room(null, {pointId: 'room:Pink'}), room(null, {pointId: 'room:draft:'}), room(null, {url: 'x'})]) assert.equal(parseHostMessage(bad), null);
  p.port.close();
});

test('a room that the host opens for the player waits for the list that names it and for the end of a pause', async () => {
  const p = await open(), say = (pointId: unknown) => ({type: 'anify.scene.open', v: 1, pointId});
  for (const bad of [GAME, 'room:Pink', null, undefined]) assert.equal(parseHostMessage(say(bad)), null);
  p.bind();
  await p.say(start([]));
  await p.say({type: 'anify.scene.points', v: 1, points: [pink]});
  await p.say(say(pink.pointId));
  assert.equal(p.read(), '\n');
  assert.equal(p.take(), null);
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(p.take(), null);
  assert.equal(p.read(), '\nroom:pink-room\t粉色房间\n');
  await p.say({type: 'anify.scene.pause', v: 1});
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(p.take(), null);
  await p.say({type: 'anify.scene.resume', v: 1});
  assert.deepEqual(p.take(), ['open', {pointId: pink.pointId}, 0]);
  p.port.close();
});

const tile = {id: 't1', piece: 'tile-1', at: [0, 0.01, 0], turn: [-90, 0, 0], touch: true};
const show = (objects: unknown = [tile], extra = {}) => ({type: 'anify.scene.show', v: 1, ms: 200, objects, seats: [], ...extra});
const stage = (extra = {}) => ({type: 'anify.scene.stage', v: 1, pointId: GAME, model: new ArrayBuffer(8), seats: [{name: '阿澄'}], ...extra});

test('a table, its latest show and the end of the game reach UE in order, also while the host covers the scene', async () => {
  const p = await open();
  await p.say(start([game]));
  await p.say(stage());
  p.bind();
  await p.say(stage({pointId: 'game:' + 'f'.repeat(32)}));
  assert.deepEqual(p.inbox, [{type: 'anify.scene.staged', v: 1, ok: false}, {type: 'anify.scene.staged', v: 1, ok: false}]);
  await p.say({type: 'anify.scene.pause', v: 1});
  await p.say(stage());
  await p.say(show([{id: 'old', piece: 'tile-1', hand: 0, touch: true}]));
  await p.say(show([tile, {id: 't2', piece: 'tile-1', hand: 13, raised: true}], {seats: [{note: 'a\n' + 'b'.repeat(50), say: 'c'.repeat(70)}]}));
  assert.deepEqual(p.take(), ['stage', {seats: [{name: '阿澄'}]}, 8]);
  assert.deepEqual(p.take(), ['show', {ms: 200, objects: [tile, {id: 't2', piece: 'tile-1', hand: 13, raised: true}],
    seats: [{note: 'a ' + 'b'.repeat(38), say: 'c'.repeat(60)}]}, 0]);
  assert.equal(p.take(), null);
  p.inbox.length = 0;
  p.scene.staged(true);
  p.scene.pick('t1');
  await p.say({type: 'anify.scene.resume', v: 1});
  for (const id of ['t1', 't2', 'old', 'nothing']) p.scene.pick(id);
  assert.equal(p.scene.leave(), true);
  await p.say(show());
  await p.say({type: 'anify.scene.leave', v: 1});
  assert.deepEqual(p.take(), ['leave', {}, 0]);
  p.scene.pick('t1');
  await settle();
  assert.deepEqual(p.inbox, [{type: 'anify.scene.staged', v: 1, ok: true}, {type: 'anify.scene.pick', v: 1, id: 't1'}, {type: 'anify.scene.leave', v: 1}]);
  p.port.close();
});

test('keys for the buttons of the host pass also under its panel, and a held one no faster than 20 times a second', async () => {
  const p = await open();
  await p.say(start([game]));
  p.bind();
  await p.say({type: 'anify.scene.pause', v: 1});
  for (const key of ['next', 'next', 'press', 'away']) p.scene.button(key);
  await new Promise(resolve => setTimeout(resolve, 60));
  p.scene.button('previous');
  await p.say({type: 'anify.scene.resume', v: 1});
  assert.deepEqual(p.inbox, ['next', 'press', 'away', 'previous'].map(key => ({type: 'anify.scene.button', v: 1, key})));
  p.port.close();
});

test('a table or a show with anything off contract is refused as a whole', () => {
  const many = (count: number) => Array.from({length: count}, (_, i) => ({...tile, id: 't' + i}));
  for (const good of [stage({seats: []}), show([]), show(many(300)), show([{id: 'a', piece: 'x', at: [0, 0, 0], scale: 0.25}], {seats: [{}, {say: ''}, {note: 'n'}]})])
    assert.ok(parseHostMessage(good));
  const held = {id: 'h', piece: 'tile-1', hand: 0};
  for (const bad of [
    stage({pointId: 'room:pink'}), stage({model: null}), stage({model: 'glb'}), stage({seats: Array(4).fill({name: 'a'})}), stage({seats: [{name: 1}]}),
    stage({seats: [{name: 'a', url: 'x'}]}), stage({rules: 1}),
    show(many(301)), show('x'), show([null]), show([tile, tile]), show([tile, {...tile, id: 'T1'}]), show([tile], {ms: -1}), show([tile], {ms: NaN}), show([tile], {ms: 1e9}),
    show([tile], {status: 'x'}), show([tile], {seats: [{say: 1}]}), show([tile], {seats: [{html: ''}]}), show([tile], {seats: [{}, {}, {}, {}]}),
    ...[{id: ''}, {id: 'a\nb'}, {id: 'x'.repeat(65)}, {piece: 5}, {at: [0, 0]}, {at: [0, 0, Infinity]}, {at: [0, 0, 11]}, {at: undefined}, {turn: [0, 0, '1']}, {scale: 0.2}, {scale: 4.1}, {scale: NaN}, {scale: '1'}, {scale: null}, {touch: false}, {raised: true}, {hand: 1}]
      .map(change => show([{...tile, ...change}])),
    ...[{hand: 14}, {hand: -1}, {hand: 1.5}, {hand: '1'}, {turn: [0, 0, 0]}, {scale: 1}, {raised: 1}].map(change => show([{...held, ...change}])),
    show([held, {...held, id: 'i'}]), {type: 'anify.scene.leave', v: 1, now: true},
  ]) assert.equal(parseHostMessage(bad), null, JSON.stringify(bad));
});

test('the height of the status bar passes on after start, also under a panel, and only as a number from 0 to 200', async () => {
  const insets = (top: unknown, extra = {}) => ({type: 'anify.scene.insets', v: 1, top, ...extra});
  for (const bad of [-1, 200.1, NaN, Infinity, '59', null, undefined]) assert.equal(parseHostMessage(insets(bad)), null);
  assert.equal(parseHostMessage(insets(59, {bottom: 34})), null);
  const p = await open(), tops: number[] = [];
  page.canvas.setSolaceTop = top => { tops.push(top); };
  await p.say(insets(10));
  await p.say(start());
  await p.say(insets(59));
  await p.say({type: 'anify.scene.pause', v: 1});
  await p.say(insets(0));
  await p.say({type: 'anify.scene.resume', v: 1});
  assert.deepEqual(tops, [59, 0]);
  p.port.close();
});

test('the language of the page reaches UE, also when it comes before UE binds', async () => {
  const say = (language: unknown) => ({type: 'anify.scene.language', v: 1, language});
  for (const bad of ['fr', 'EN', '', null, undefined, ['en']]) assert.equal(parseHostMessage(say(bad)), null);
  const p = await open();
  await p.say(start());
  await p.say(say('en'));
  p.bind();
  assert.equal(p.state[4], 1);
  await p.say(say('zh'));
  assert.equal(p.state[4], 0);
  p.port.close();
});

test('the host learns when a menu opens and closes, also when a pause closes it', async () => {
  const p = await open();
  await p.say(start());
  p.bind();
  p.scene.menu(true);
  await p.say({type: 'anify.scene.pause', v: 1});
  p.scene.menu(false);
  await p.say({type: 'anify.scene.resume', v: 1});
  assert.deepEqual(p.inbox, [true, false].map(open => ({type: 'anify.scene.menu', v: 1, open})));
  p.port.close();
});

test('activate carries a listed id only, once, and never while paused', async () => {
  const p = await open();
  p.bind();
  await p.say(start([adventure]));
  assert.deepEqual([GAME, 'adventure:worlds', 'adventure:worlds'].map(p.scene.activate), [false, true, false]);
  await p.say({type: 'anify.scene.pause', v: 1});
  assert.equal(p.state[0], 1);
  assert.equal(page.canvas.cancelled, 1);
  p.scene.activate('adventure:worlds');
  await p.say({type: 'anify.scene.resume', v: 1});
  assert.equal(p.state[0], 0);
  assert.deepEqual(p.inbox, [{type: 'anify.scene.activate', v: 1, pointId: 'adventure:worlds'}]);
  p.scene.activate('adventure:worlds');
  await settle();
  assert.equal(p.inbox.length, 2);
  p.port.close();
});

test('the entry that explains how to build a room reaches the page, and UE waits for no room', async () => {
  const p = await open();
  p.bind();
  await p.say(start([pink, {pointId: 'room:new', kind: 'room', title: '做一间自己的房间'}]));
  assert.equal(p.scene.activate('room:new'), false);
  await settle();
  assert.deepEqual(p.inbox, [{type: 'anify.scene.activate', v: 1, pointId: 'room:new'}]);
  p.port.close();
});

test('the scene takes the keyboard only from the host or the player', async () => {
  const p = await open();
  await p.say(start());
  page.canvas.focus(); // the engine page does this when it can play
  await p.say({type: 'anify.scene.pause', v: 1});
  await p.say({type: 'anify.scene.resume', v: 1});
  assert.equal(page.canvas.focuses, 0);
  page.focused = true;
  window.dispatchEvent(new Event('focus'));
  assert.equal(page.canvas.focuses, 1);
  page.focused = false;
  Object.defineProperty(navigator, 'userActivation', {configurable: true, value: {isActive: true}});
  page.canvas.focus(); // the engine does this on a click in the scene
  Reflect.deleteProperty(navigator, 'userActivation');
  assert.equal(page.canvas.focuses, 2);
  p.port.close();
});

test('the scene is silent until the host turns the sound on, and a pause silences it whatever the page or engine resumes', async () => {
  const p = await open();
  p.bind();
  await p.say(start());
  class Context {
    state = 'running';
    async resume() { this.state = 'running'; }
    async suspend() { this.state = 'suspended'; }
  }
  const context = window.Module.ueAudioContext = new Context();
  await new Promise(resolve => setTimeout(resolve, 300));
  await context.resume(); // the first touch
  assert.equal(context.state, 'suspended');
  await p.say({type: 'anify.scene.sound', v: 1, on: true});
  assert.equal(context.state, 'running');
  document.pointerLockElement = page.canvas;
  await p.say({type: 'anify.scene.pause', v: 1});
  await context.resume();
  assert.equal(context.state, 'suspended');
  assert.equal(document.pointerLockElement, null);
  assert.equal(window.Module.ueWebExitingLock, true);
  const late = window.Module.ueAudioContext = new Context();
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal(late.state, 'suspended');
  await p.say({type: 'anify.scene.resume', v: 1});
  assert.equal(late.state, 'running');
  await p.say({type: 'anify.scene.sound', v: 1, on: false});
  await p.say({type: 'anify.scene.pause', v: 1});
  await p.say({type: 'anify.scene.resume', v: 1});
  assert.equal(late.state, 'suspended');
  p.port.close();
});

test('playable needs UE, a first frame and a lifted cover; failures end the session without a reload', async () => {
  const p = await open();
  page.body.dataset.cover = 'lifted';
  page.mutate!();
  window.dispatchEvent(new Event('ue-first-canvas-frame'));
  await settle();
  assert.deepEqual(p.inbox, []);
  p.bind();
  await settle();
  assert.deepEqual(p.progress.at(-1), {type: 'anify.scene.progress', v: 1, cover: 'lifted', tier: 'unknown', frame: true, bound: true});
  assert.deepEqual(p.inbox, [{type: 'anify.scene.playable', v: 1}]);
  const stored: Record<string, string> = {};
  Object.defineProperty(globalThis, 'sessionStorage', {configurable: true, value: {setItem(key: string, value: string) { stored[key] = value; }}});
  globalThis.gpuFallbackKey = 'ue.AnifyUE.gpuFallback';
  assert.equal(window.restartPage('pipeline-deferred', {from: 'deferred'}), false);
  assert.deepEqual(stored, {'ue.AnifyUE.gpuFallback': '{"from":"deferred"}'});
  window.ueOnWebGPUDeviceLost();
  await settle();
  assert.deepEqual(p.inbox.slice(1), [{type: 'anify.scene.failed', v: 1, code: 'load'}]);
  p.port.close();
});

test('a stalled canvas reports the cover and actual renderer without arbitrary event data', async () => {
  const p = await open();
  page.body.dataset.cover = 'level';
  window.dispatchEvent(new CustomEvent('ue-webgpu-tier', {detail: {tier: 'forward', extra: 'private'}}));
  p.bind();
  await new Promise(resolve => setTimeout(resolve, 1100));
  assert.deepEqual(p.progress, [{type: 'anify.scene.progress', v: 1, cover: 'level', tier: 'forward', bound: true, frame: false}]);
  p.port.close();
});
