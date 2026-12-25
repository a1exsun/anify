import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PublishedPrompts, renderPrompt, selectedPromptSkills, type PromptBundle } from '../../src/server/publishedPrompts.js';

const homes: string[] = [];
afterEach(async () => { vi.unstubAllGlobals(); await Promise.all(homes.splice(0).map(path => rm(path, { recursive: true, force: true }))); });
type PromptDocument = PromptBundle['documents'][number];
const doc = (content: string): PromptDocument => ({ id: 'gm-adventure', title: 'GM', category: 'gm', variables: [], filePath: 'skills/anify-gm-adventure/SKILL.md', content: '---\nname: anify-gm-adventure\ndescription: Test\n---\n'+content });
const bundle = (documents: PromptDocument[], revision = 1) => ({ revision, documents, hash: createHash('sha256').update(JSON.stringify(documents)).digest('hex') });
async function home() { const path = await mkdtemp(join(tmpdir(), 'anify-prompt-test-')); homes.push(path); return path; }

describe('PublishedPrompts', () => {
  it('checks the authority on every run and replaces instructions without changing the conversation', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json(bundle([doc('First')]))).mockResolvedValueOnce(new Response(null, { status: 304 })).mockResolvedValueOnce(Response.json(bundle([doc('Latest')], 2)));
    vi.stubGlobal('fetch', fetcher);
    const source = new PublishedPrompts('https://engine.test/mcp', await home());
    const signal = new AbortController().signal;
    const first = await source.load('user-one', signal);
    const same = await source.load('user-two', signal);
    const latest = await source.load('user-one', signal);
    expect(same.root).toBe(first.root);
    expect(latest.bundle.revision).toBe(2);
    const selected = selectedPromptSkills(latest, ['anify-gm:anify-gm-adventure'], ['anify-gm']);
    expect(await readFile(selected[0]!.path, 'utf8')).toContain('Latest');
    expect(await readFile(join(first.root, '.agents/skills/anify-gm-adventure/SKILL.md'), 'utf8')).toContain('First');
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(fetcher.mock.calls[1]![1].headers.authorization).toBe('Bearer user-two');
    expect(fetcher.mock.calls[1]![1].headers['if-none-match']).toBe(`"${first.bundle.revision}-${first.bundle.hash}"`);
  });
  it('never uses cached instructions when the authority fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json(bundle([doc('Cached')]))).mockResolvedValueOnce(new Response(null, { status: 503 })));
    const source = new PublishedPrompts('https://engine.test/mcp', await home());
    await source.load('token', new AbortController().signal);
    await expect(source.load('token', new AbortController().signal)).rejects.toThrow('unavailable');
  });
  it('rejects corrupt bundles, path traversal and ambiguous selection', async () => {
    const source = new PublishedPrompts('https://engine.test/mcp', await home());
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ ...bundle([doc('Safe')]), hash: '0'.repeat(64) })).mockResolvedValueOnce(Response.json(bundle([{ ...doc('Bad'), filePath: 'skills/../../config.toml.md' }]))));
    await expect(source.load('token', new AbortController().signal)).rejects.toThrow('hash mismatch');
    await expect(source.load('token', new AbortController().signal)).rejects.toThrow('Invalid prompt file path');
    expect(() => selectedPromptSkills({ root: '/tmp', bundle: bundle([doc('Safe')]) }, ['other:anify-gm-adventure'], ['anify-gm'])).toThrow('unavailable');
  });
  it('renders only declared template variables without evaluating inserted values', () => {
    const data = bundle([{ ...doc(''), id: 'host.turn', content: '{{value}}', variables: ['value'] }]);
    expect(renderPrompt(data, 'host.turn', { value: '{{other}}' })).toBe('{{other}}');
    expect(() => renderPrompt(data, 'host.turn')).toThrow('Missing prompt variable');
    expect(() => renderPrompt(data, 'missing')).toThrow('missing');
  });
});

it('materializes shared character instructions and selects only the active persona', async () => {
  const documents: PromptDocument[] = [doc('GM'),
    { ...doc(''), id: 'character.chat', filePath: 'shared/anify-character/skills/anify-character-chat/SKILL.md', content: '---\nname: anify-character-chat\ndescription: Chat\n---\nShared chat' },
    { ...doc(''), id: 'persona.lynn', filePath: 'plugins/anify-lynn/skills/anify-lynn-persona/SKILL.md', content: '---\nname: anify-lynn-persona\ndescription: Persona\n---\nLynn' },
  ];
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => Response.json(bundle(documents))));
  const source = new PublishedPrompts('https://engine.test/mcp', await home());
  const [first, second] = await Promise.all([source.load('one', new AbortController().signal), source.load('two', new AbortController().signal)]);
  expect(first.root).toBe(second.root);
  const skills = selectedPromptSkills(first, ['anify-lynn:anify-character-chat', 'anify-lynn:anify-lynn-persona', 'anify-lyra:anify-character-chat'], ['anify-lynn', 'anify-lyra']);
  expect(skills).toHaveLength(2);
  expect(await readFile(skills[0]!.path, 'utf8')).toContain('Shared chat');
  expect(await readFile(skills[1]!.path, 'utf8')).toContain('Lynn');
  expect(selectedPromptSkills(first, ['anify-gm-adventure'], ['anify-gm'])[0]?.name).toBe('anify-gm-adventure');
  expect(() => selectedPromptSkills(first, ['missing'], ['anify-gm'])).toThrow('unavailable');
});
