import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

import { currentConnection, forgetConnectionsOfOthers, isServiceUrl, readConnections, removeConnection, saveConnection, saveDrawing } from '../src/create/connection.ts';
import { memoryStorage } from './memoryStorage.ts';

beforeEach(() => { globalThis.localStorage = memoryStorage(); });

const claude = { kind: 'key', provider: 'anthropic', key: 'synthetic-1', model: 'claude', vision: true } as const;

test('every service keeps its own key while another one is used', () => {
  saveConnection('a', claude);
  saveConnection('a', { kind: 'custom', format: 'chat', baseUrl: 'https://own.test/v1', key: 'synthetic-2', model: 'own', vision: false });
  assert.equal(currentConnection(readConnections('a'))?.model, 'own');
  assert.equal(readConnections('a').keys.anthropic?.key, 'synthetic-1');
  assert.equal(readConnections('a').custom?.key, 'synthetic-2');
});

test('nothing is used before there is a model, or once its key is removed', () => {
  assert.equal(currentConnection(readConnections('a')), undefined);
  assert.equal(currentConnection(saveConnection('a', { ...claude, provider: 'openrouter', model: '' })), undefined);
  assert.deepEqual(currentConnection(saveConnection('a', claude)), claude);
  assert.equal(removeConnection('a', 'openrouter').using, 'anthropic');
  assert.equal(currentConnection(removeConnection('a', 'anthropic')), undefined);
  assert.doesNotMatch(JSON.stringify(localStorage.getItem('anify-create-connection')), /synthetic/);
});

test('a ChatGPT plan is used beside the keys, and signing out leaves them', () => {
  const plan = { kind: 'chatgpt', format: 'responses', baseUrl: 'http://localhost:5173/__local/chatgpt/v1', key: '', model: 'gpt' } as const;
  saveConnection('a', claude);
  assert.deepEqual(currentConnection(saveConnection('a', plan)), plan);
  assert.equal(readConnections('a').keys.anthropic?.key, 'synthetic-1');
  assert.equal(currentConnection(removeConnection('a', 'chatgpt')), undefined);
  assert.equal(readConnections('a').chatgpt, undefined);
});

test('who draws is forgotten with the key or the address that it used, and only then', () => {
  saveConnection('a', claude);
  saveConnection('a', { ...claude, provider: 'openai' });
  saveConnection('a', { kind: 'custom', format: 'chat', baseUrl: 'https://own.test/v1', key: 'synthetic-2', model: 'own' });
  for (const using of ['openai', 'custom'] as const) {
    saveDrawing('a', { using, model: 'image' });
    assert.deepEqual(removeConnection('a', 'anthropic').drawing, { using, model: 'image' });
    assert.equal(removeConnection('a', using).drawing, undefined);
    assert.equal(readConnections('a').drawing, undefined);
  }
});

test('the keys go with the account', () => {
  saveConnection('a', claude);
  forgetConnectionsOfOthers('a');
  assert.equal(readConnections('a').using, 'anthropic');
  assert.deepEqual(readConnections('b'), { keys: {} });
  forgetConnectionsOfOthers('b');
  assert.equal(localStorage.length, 0);
  saveConnection('a', claude);
  forgetConnectionsOfOthers(undefined);
  assert.equal(localStorage.length, 0);
});

test('only https addresses are taken', () => {
  for (const good of ['https://own.test/v1', 'https://own.test:8443']) assert.equal(isServiceUrl(good), true, good);
  for (const bad of ['', 'own.test', 'http://own.test/v1', 'http://localhost:11434/v1', 'https://user:pass@own.test', 'https://own.test/v1?key=1', 'javascript:alert(1)']) assert.equal(isServiceUrl(bad), false, bad);
});
