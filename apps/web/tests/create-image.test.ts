import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, test } from 'node:test';

import { readConnections, removeConnection, saveConnection, saveDrawing } from '../src/create/connection.ts';
import { drawPicture, loadPictureModels, pictureConnection, PictureError, type PictureConnection } from '../src/create/image.ts';
import { fakeModel } from '../../../tools/local/models.ts';
import { memoryStorage } from './memoryStorage.ts';

const KEY = 'synthetic-key-0001';
const FIGURE = readFileSync(new URL('../../../tools/local/figure.webp', import.meta.url));
let requests: { url: string; headers: Headers; body: any }[] = [];
let answer: (request: Request) => Response | Promise<Response> = fakeModel;
globalThis.fetch = async (input, init) => {
  const request = new Request(input as string, init);
  requests.push({ url: request.url, headers: request.headers, body: init?.body ? JSON.parse(init.body as string) : null });
  return answer(request);
};
beforeEach(() => { globalThis.localStorage = memoryStorage(); requests = []; answer = fakeModel; });

const openai: PictureConnection = { using: 'openai', model: 'fixed-figure', baseUrl: 'https://api.openai.com/v1', key: KEY };
const reasonOf = (drawing: Promise<Blob>) => drawing.then(() => 'drawn', (error) => error instanceof PictureError ? error.reason : error.name);

test('a key that is here also draws, until the player chooses who does', () => {
  const now = () => pictureConnection(readConnections('a'));
  saveConnection('a', { kind: 'key', provider: 'anthropic', key: 'other', model: 'claude' });
  assert.equal(now(), undefined);
  saveConnection('a', { kind: 'key', provider: 'openrouter', key: 'router', model: '' });
  assert.deepEqual(now(), { using: 'openrouter', model: 'openai/gpt-image-2.6-flare', baseUrl: 'https://openrouter.ai/api/v1', key: 'router' });
  saveConnection('a', { kind: 'custom', format: 'chat', baseUrl: 'https://own.test/v1', key: 'own', model: 'own-chat' });
  saveDrawing('a', { using: 'custom', model: '' });
  assert.equal(now(), undefined);
  saveDrawing('a', { using: 'custom', model: 'own-image' });
  assert.deepEqual(now(), { using: 'custom', model: 'own-image', baseUrl: 'https://own.test/v1', key: 'own' });
  // Another chat model does not change who draws.
  assert.equal(saveConnection('a', { kind: 'key', provider: 'openai', key: KEY, model: 'gpt' }).drawing?.using, 'custom');
  removeConnection('a', 'custom');
  assert.deepEqual([now()?.using, now()?.key], ['openai', KEY]);
});

test('each service gets the request that it documents, with the key only in the header', async () => {
  const same = { prompt: 'A sailor', background: 'transparent', output_format: 'webp', output_compression: 80 };
  for (const [connection, url, shape] of [
    [openai, 'https://api.openai.com/v1/images/generations', { size: '1024x1536' }],
    [{ ...openai, using: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1' }, 'https://openrouter.ai/api/v1/images/generations', { aspect_ratio: '2:3' }],
    [{ ...openai, using: 'custom', baseUrl: 'https://own.test/v1' }, 'https://own.test/v1/images/generations', { size: '1024x1536' }],
  ] as const) {
    const picture = await drawPicture({ connection, prompt: 'A sailor' });
    assert.equal(picture.type, 'image/webp');
    assert.deepEqual(Buffer.from(await picture.arrayBuffer()), FIGURE);
    const { headers, ...request } = requests.at(-1)!;
    assert.deepEqual(request, { url, body: { model: 'fixed-figure', ...same, ...shape } });
    assert.equal(headers.get('authorization'), `Bearer ${KEY}`);
    assert.doesNotMatch(JSON.stringify(request), new RegExp(KEY));
  }
});

test('every failure has its reason, and none is asked for twice', async () => {
  for (const [model, reason] of [['fail-401', 'key'], ['fail-402', 'credit'], ['fail-429', 'busy'], ['fail-500', 'service'], ['fail-refused', 'refused']] as const) {
    assert.equal(await reasonOf(drawPicture({ connection: { ...openai, model }, prompt: 'A sailor' })), reason, model);
  }
  assert.equal(requests.length, 5);
  for (const [response, reason] of [
    [Response.json({ error: { code: 403, message: 'Input was flagged', metadata: { reasons: ['violence'], flagged_input: '…' } } }, { status: 403 }), 'refused'],
    [Response.json({ error: { message: 'Unknown parameter for this image endpoint.' } }, { status: 400 }), 'request'],
    [Response.json({ data: [{ url: 'https://elsewhere.test/picture' }] }), 'service'],
    [Response.json({ data: [{ b64_json: 'iVBORw0KGgo=' }] }), 'webp'],
    [new Response('{"data": [{"b64_'), 'cut'],
  ] as const) {
    answer = () => response;
    assert.equal(await reasonOf(drawPicture({ connection: openai, prompt: 'A sailor' })), reason);
  }
  answer = () => { throw new TypeError('Failed to fetch'); };
  assert.equal(await reasonOf(drawPicture({ connection: openai, prompt: 'A sailor' })), 'unreachable');
});

test('the player can stop a drawing', async () => {
  const stop = new AbortController();
  const drawing = reasonOf(drawPicture({ connection: { ...openai, model: 'fail-slow' }, prompt: 'A sailor', signal: stop.signal }));
  stop.abort();
  assert.equal(await drawing, 'AbortError');
});

test('only models that deliver a small transparent webp are offered', async () => {
  assert.deepEqual((await loadPictureModels('openai')).map(({ id }) => id).includes('gpt-image-2.6-flare'), true);
  assert.equal((await loadPictureModels('openrouter'))[0]!.id, 'fixed-figure');
  const all = { background: { values: ['auto', 'transparent'] }, output_format: { values: ['png', 'webp'] }, output_compression: { min: 0, max: 100 } };
  answer = () => Response.json({ data: [
    { id: 'good', name: 'Good', supported_parameters: all },
    { id: 'opaque', name: 'Opaque', supported_parameters: { ...all, background: { values: ['auto', 'opaque'] } } },
    { id: 'no-webp', name: 'PNG', supported_parameters: { ...all, output_format: { values: ['png'] } } },
    { id: 'silent', name: 'Silent', supported_parameters: {} },
  ] });
  assert.deepEqual(await loadPictureModels('openrouter'), [{ id: 'good', name: 'Good' }]);
});
