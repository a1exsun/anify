import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PublishedPrompts, renderPrompt, promptSkill, type PromptBundle } from '../../src/server/publishedPrompts.js';

const homes: string[] = [];
afterEach(async () => { vi.unstubAllGlobals(); await Promise.all(homes.splice(0).map(path => rm(path, { recursive: true, force: true }))); });
type PromptDocument = PromptBundle['documents'][number];
const doc = (content: string): PromptDocument => ({ id: 'gm-adventure', title: 'GM', category: 'gm', variables: [], filePath: 'skills/anify-gm-adventure/SKILL.md', content: '---\nname: anify-gm-adventure\ndescription: Test\n---\n'+content });
const bundle = (documents: PromptDocument[]) => ({ documents, hash: createHash('sha256').update(JSON.stringify(documents)).digest('hex') });
async function home() { const path = await mkdtemp(join(tmpdir(), 'anify-prompt-test-')); homes.push(path); return path; }

describe('PublishedPrompts', () => {
  it('checks the authority on every run and replaces instructions without changing the conversation', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json(bundle([doc('First')]))).mockResolvedValueOnce(new Response(null, { status: 304 })).mockResolvedValueOnce(Response.json(bundle([doc('Latest')])));
    vi.stubGlobal('fetch', fetcher);
    const source = new PublishedPrompts('https://engine.test/mcp', await home());
    const signal = new AbortController().signal;
    const first = await source.load([], signal);
    const same = await source.load([], signal);
    const latest = await source.load([], signal);
    expect(same.root).toBe(first.root);
    expect(await readFile(promptSkill(latest, true).path, 'utf8')).toContain('Latest');
    expect(await readFile(join(first.root, '.agents/skills/anify-gm-adventure/SKILL.md'), 'utf8')).toContain('First');
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(fetcher.mock.calls[1]![1].headers['if-none-match']).toBe(`"${first.bundle.hash}"`);
  });
  it('never uses cached instructions when the authority fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json(bundle([doc('Cached')]))).mockResolvedValueOnce(new Response(null, { status: 503 })));
    const source = new PublishedPrompts('https://engine.test/mcp', await home());
    await source.load([], new AbortController().signal);
    await expect(source.load([], new AbortController().signal)).rejects.toThrow('unavailable');
  });
  it('rejects corrupt bundles, path traversal and an unknown skill', async () => {
    const source = new PublishedPrompts('https://engine.test/mcp', await home());
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ ...bundle([doc('Safe')]), hash: '0'.repeat(64) })).mockResolvedValueOnce(Response.json(bundle([{ ...doc('Bad'), filePath: 'skills/../../config.toml.md' }]))));
    await expect(source.load([], new AbortController().signal)).rejects.toThrow('hash mismatch');
    await expect(source.load([], new AbortController().signal)).rejects.toThrow('Invalid prompt file path');
    expect(() => promptSkill({ root: '/tmp', bundle: bundle([doc('Safe')]) }, true, 'missing')).toThrow('unavailable');
  });
  it('renders only declared template variables without evaluating inserted values', () => {
    const data = bundle([{ ...doc(''), id: 'host.turn', content: '{{value}}', variables: ['value'] }]);
    expect(renderPrompt(data, 'host.turn', { value: '{{other}}' })).toBe('{{other}}');
    expect(() => renderPrompt(data, 'host.turn')).toThrow('Missing prompt variable');
    expect(() => renderPrompt(data, 'missing')).toThrow('missing');
  });
});

it('gives a character chat its own skill and the persona of each character, which it reads one by one', async () => {
  const documents: PromptDocument[] = [doc('GM'),
    { ...doc(''), id: 'character.chat', filePath: 'skills/anify-character-chat/SKILL.md', content: '---\nname: anify-character-chat\ndescription: Chat\n---\nShared chat' }];
  vi.stubGlobal('fetch', vi.fn(async (url: URL) => {
    const id = /^\/api\/v1\/personas\/(.+)$/.exec(url.pathname)?.[1];
    return !id ? Response.json(bundle(documents)) : id === 'nobody' ? new Response(null, { status: 404 }) : id === 'broken' ? new Response(null, { status: 500 }) : new Response(`I am ${id}.`, { headers: id === 'bo' ? {} : { 'x-anify-adult': String(id !== 'closed') } });
  }));
  const source = new PublishedPrompts('https://engine.test/mcp', await home());
  const { signal } = new AbortController();
  const [first, second] = await Promise.all([source.load(['ada', 'bo'], signal), source.load(['bo'], signal)]);
  expect(first.root).toBe(second.root);
  expect([first.personas, second.personas]).toEqual([{ ada: 'I am ada.', bo: 'I am bo.' }, { bo: 'I am bo.' }]);
  expect(await readFile(promptSkill(first, false).path, 'utf8')).toContain('Shared chat');
  expect(promptSkill(first, true).name).toBe('anify-gm-adventure');
  expect((await source.load(['ada', 'nobody'], signal)).personas).toEqual({ ada: 'I am ada.' });
  // Everybody must be open for R18. Who is unknown or says nothing is not, and the GM alone has nobody to ask.
  const adult = async (...ids: string[]) => (await source.load(ids, signal)).adult;
  expect(await Promise.all([adult(), adult('ada'), adult('ada', 'cy'), adult('bo'), adult('closed'), adult('ada', 'closed'), adult('ada', 'nobody')])).toEqual([true, true, true, false, false, false, false]);
  await expect(source.load(['broken'], signal)).rejects.toThrow('Persona of broken unavailable (500)');
});
