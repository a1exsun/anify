import assert from 'node:assert/strict';
import {afterEach, test} from 'node:test';
import {connectGame} from '../src/game-port.ts';
import {fpsOf, openLink} from '../src/link.ts';
import {catalogWith, message} from '../src/protocol.ts';
import type {Adapter, Build, Models, Value} from '../src/protocol.ts';

const HOST = 'http://host.test', GAME = 'http://game.test';
const settle = (ms = 30) => new Promise(resolve => setTimeout(resolve, ms));
const cleanups: (() => void)[] = [];
afterEach(() => { for (const run of cleanups.splice(0)) run(); });

// Two windows that deliver messages the way browsers do, including the target origin check.
function windows() {
  // Only the members the overlay uses.
  const make = (origin: string, parent?: Window) => Object.assign(new EventTarget(), {origin, parent}) as unknown as Window;
  const host = make(HOST), game = make(GAME, host);
  const post = (to: Window, from: Window) => (data: unknown, target: unknown, ports: Transferable[] = []) => {
    if (target === to.origin) deliver(to, {data, source: from, origin: from.origin, ports});
  };
  host.postMessage = post(host, game);
  game.postMessage = post(game, host);
  return {host, game};
}
const deliver = (to: Window, fields: object) => to.dispatchEvent(Object.assign(new Event('message'), fields));

interface Start {origins?: string[]; build?: Build; apply?: Adapter['apply']; link?: Partial<Parameters<typeof openLink>[0]>}
const silent = {postMessage() {}} as unknown as Window;

function start({origins = [HOST], build = 'test', apply, link: options = {}}: Start = {}) {
  const {host, game} = windows();
  const initial: Record<string, number> = {'light.exposure': 0, 'light.bloom': 1};
  const values = {...initial}, calls: unknown[] = [];
  const port = connectGame({self: game, origins, build, source: 'ue', adapter: {
    describe: async () => Object.keys(values).map(id => ({id, value: values[id]!, initial: initial[id]!, min: 0, max: 2})),
    apply: apply ?? (async (id, value) => { calls.push([id, value]); values[id] = Number(value); return {...values}; }),
    reset: async id => { calls.push(['reset', id]); Object.assign(values, id ? {[id]: initial[id]!} : initial); return {...values}; },
  }});
  let frame = 0;
  const beat = setInterval(() => port.metrics(++frame, [20]), 50);
  const link = openLink({self: host, gameWindow: game, gameOrigin: GAME, onChange() {}, ...options});
  cleanups.push(() => { clearInterval(beat); port.close(); link.close(); });
  return {host, game, port, link, calls, values, beat, param: (id: string) => link.state.params.get(id)!};
}

test('goes live on UE frames only, and derives FPS from UE frame times', async () => {
  const {link, beat} = start();
  clearInterval(beat);
  await settle(60);
  assert.equal(link.state.phase, 'connecting');
  const live = start();
  await settle(120);
  assert.equal(live.link.state.phase, 'live');
  assert.equal(fpsOf(live.link.state.frameMs), 50);
  assert.equal(fpsOf([]), null);
  assert.equal(fpsOf([...Array(100).fill(100), ...Array(100).fill(10)]), 100);
});

test('strangers get no answer, on either side', async () => {
  const wrongHost = start({origins: ['http://other.test']});
  const wrongGame = start({link: {gameOrigin: 'http://evil.test'}});
  const {host, game, link} = start({link: {gameWindow: silent}});
  const {port1} = new MessageChannel();
  const forged = message('ready', {session: '0'.repeat(32), source: 'ue', build: 'test', params: []});
  deliver(host, {data: forged, source: game, origin: GAME, ports: [port1]});
  await settle(120);
  port1.close();
  for (const each of [wrongHost.link, wrongGame.link, link]) assert.equal(each.state.phase, 'connecting');
});

test('a wrong session is ignored; an off-contract answer to the right one is refused', async () => {
  let hello: {session: string} | undefined;
  const {host} = windows();
  const gameWindow = {postMessage: (data: {session: string}) => { hello = data; }} as unknown as Window;
  const link = openLink({self: host, gameWindow, gameOrigin: GAME, onChange() {}});
  const answer = (over: object) => deliver(host, {source: gameWindow, origin: GAME, ports: [],
    data: message('ready', {session: hello!.session, source: 'ue', build: 'test', params: [], ...over})});
  answer({session: '0'.repeat(32), build: 'shipping'});
  assert.equal(link.state.phase, 'connecting');
  answer({build: 'shipping'});
  assert.equal(link.state.phase, 'rejected');
  link.close();
});

test('shipping builds and loose origins cannot open the game side', () => {
  assert.throws(() => start({build: 'shipping' as Build}), /development or test/);
  for (const origin of ['*', 'null', 'http://host.test/']) assert.throws(() => start({origins: [origin]}), /exact/);
});

test('a drag is coalesced, confirmed by read-back, and can be reset', async () => {
  const {link, calls, param} = start();
  await settle(120);
  for (let i = 1; i <= 50; i++) link.set('light.exposure', i / 50);
  assert.equal(param('light.exposure').status, 'pending');
  assert.equal(param('light.exposure').value, 0); // not confirmed yet
  await settle(250);
  assert.deepEqual(calls, [['light.exposure', .02], ['light.exposure', 1]]);
  assert.deepEqual([param('light.exposure').value, param('light.exposure').status], [1, 'ok']);
  link.set('light.exposure', 5);
  link.set('light.unknown', 1);
  await settle(150);
  assert.equal(calls.length, 2);
  link.reset();
  await settle(150);
  assert.deepEqual([param('light.exposure').value, param('light.exposure').status], [0, 'ok']);
});

test('a different read-back and a UE failure are both shown', async () => {
  let fail = false;
  const {link, param} = start({apply: async () => { if (fail) throw new Error('expected in this test'); return {'light.exposure': .5, 'light.bloom': 1}; }});
  await settle(120);
  link.set('light.exposure', 1);
  await settle(150);
  assert.deepEqual([param('light.exposure').value, param('light.exposure').status], [.5, 'mismatch']);
  fail = true;
  link.set('light.exposure', 1);
  await settle(150);
  assert.deepEqual([param('light.exposure').value, param('light.exposure').status], [.5, 'failed']);
});

test('an unanswered change times out and is never shown as applied', async () => {
  const {link, param} = start({apply: () => new Promise(() => {})});
  await settle(120);
  link.set('light.exposure', 1);
  await settle(3400);
  assert.deepEqual([param('light.exposure').value, param('light.exposure').status], [0, 'timeout']);
});

test('stopped or repeated frames mean lost; new frames open a new session with fresh values', async () => {
  const {link, port, beat, values, param} = start();
  await settle(120);
  clearInterval(beat);
  values['light.bloom'] = 2;
  const repeat = setInterval(() => port.metrics(1, [16]), 50);
  await settle(2500);
  clearInterval(repeat);
  assert.equal(link.state.phase, 'lost');
  assert.equal(fpsOf(link.state.frameMs), null);
  let frame = 1000;
  const again = setInterval(() => port.metrics(++frame, [16]), 50);
  cleanups.push(() => clearInterval(again));
  await settle(1600);
  assert.equal(link.state.phase, 'live');
  assert.equal(param('light.bloom').value, 2);
});

test('a change UE finishes after the session was replaced still reaches the new one', async () => {
  let finish: (values: Record<string, number>) => void;
  const {link, port, beat, param} = start({apply: () => new Promise(resolve => { finish = resolve; })});
  await settle(120);
  link.set('light.exposure', 1);
  await settle();
  clearInterval(beat);
  await settle(2500);
  assert.equal(param('light.exposure').value, 0);
  finish!({'light.exposure': 1});
  port.metrics(1000, [16]);
  await settle();
  assert.equal(link.state.phase, 'live');
  assert.deepEqual([param('light.exposure').value, param('light.exposure').status], [1, null]);
});

test('a replaced session can no longer command UE, and a repeated hello opens nothing', async () => {
  const {host, game, calls} = start({link: {gameWindow: silent}});
  const ports: MessagePort[] = [];
  host.addEventListener('message', event => ports.push(...event.ports));
  const hello = (letter: string) => deliver(game, {data: message('hello', {session: letter.repeat(32)}), source: host, origin: HOST});
  hello('a');
  await settle();
  hello('a');
  await settle();
  assert.equal(ports.length, 1);
  hello('b');
  await settle();
  assert.equal(ports.length, 2);
  ports[0]!.postMessage(message('set', {seq: 1, id: 'light.exposure', value: 1}));
  await settle();
  assert.deepEqual(calls, []);
  ports[1]!.postMessage(message('set', {seq: 1, id: 'light.exposure', value: 1}));
  await settle();
  assert.deepEqual(calls, [['light.exposure', 1]]);
  ports[1]!.close();
});

test('hello from another origin, another window or with a malformed session is not answered', async () => {
  const {host, game} = start({link: {gameWindow: silent}});
  let answers = 0;
  host.addEventListener('message', () => answers++);
  const good = {data: message('hello', {session: 'c'.repeat(32)}), source: host, origin: HOST};
  for (const over of [{origin: 'http://evil.test'}, {origin: 'null'}, {source: {}}, {source: null},
    {data: message('hello', {session: 'C'.repeat(32)})}, {data: {...good.data, extra: 1}}]) deliver(game, {...good, ...over});
  await settle();
  assert.equal(answers, 0);
  deliver(game, good);
  await settle();
  assert.equal(answers, 1);
});

test('a second model works only when both ends list it, and goes there and back', async t => {
  const connect = async (gameModels?: Models, hostModels?: Models) => {
    const {host, game} = windows(), calls: Value[] = [];
    let value: Value = 'default';
    const read = async () => ({'model.character': value});
    const port = connectGame({self: game, origins: [HOST], build: 'test', source: 'ue', models: gameModels, adapter: {
      describe: async () => [{id: 'model.character', value, initial: 'default', options: ['default', 'model-b']}],
      apply: async (_, next) => { calls.push(value = next); return read(); },
      reset: async () => { value = 'default'; return read(); },
    }});
    let frame = 0;
    const beat = setInterval(() => port.metrics(++frame, [20]), 50);
    const link = openLink({self: host, gameWindow: game, gameOrigin: GAME, onChange() {}, catalog: catalogWith(hostModels)});
    cleanups.push(() => { clearInterval(beat); port.close(); link.close(); });
    await settle(120);
    return {link, calls, param: link.state.params.get('model.character')};
  };
  const models = {'model-b': 'B'};
  t.mock.method(console, 'error', () => {}); // the game says why it will not answer
  assert.equal((await connect(undefined, models)).link.state.phase, 'connecting');
  assert.equal((await connect(models, undefined)).link.state.phase, 'rejected');
  const {link, calls, param} = await connect(models, models);
  assert.equal(link.state.phase, 'live');
  link.set('model.character', 'model-c');
  link.set('model.character', 'model-b');
  await settle(60);
  assert.deepEqual([calls, param!.value, param!.status], [['model-b'], 'model-b', 'ok']);
  link.reset('model.character');
  await settle(150);
  assert.deepEqual([param!.value, param!.status], ['default', 'ok']);
});

test('the game side limits the rate by itself and refuses unknown commands', async () => {
  const {host, game} = start();
  await settle(60);
  let port: MessagePort | undefined;
  host.addEventListener('message', event => { [port] = event.ports; });
  deliver(game, {data: message('hello', {session: 'b'.repeat(32)}), source: host, origin: HOST});
  await settle();
  const errors: string[] = [];
  assert.ok(port);
  port.onmessage = ({data}) => { if (data.type === 'anify.e2e.state') errors.push(data.error); };
  port.postMessage({type: 'anify.e2e.exec', v: 1, seq: 1, command: 'quit'});
  for (let seq = 2; seq <= 30; seq++) port.postMessage(message('reset', {seq, id: null}));
  await settle(60);
  port.close();
  assert.equal(errors[0], 'invalid');
  assert.equal(errors.filter(error => error === 'rate').length, 10);
});
