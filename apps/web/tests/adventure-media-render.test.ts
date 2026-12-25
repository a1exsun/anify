import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { build, type Rolldown } from 'vite';

const source = (path: string) => fileURLToPath(new URL(`../src/${path}`, import.meta.url));
const ENTRY = `
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server.edge';
import { AdventureMediaCard } from '@/components/adventure/AdventureMediaCard';
import { AdventureBackground } from '@/components/AdventureBackground';
import { MemoryMedia } from '@/components/memory/MemoryMedia';
const none = () => undefined;
export const show = (media) => [
  createElement(AdventureMediaCard, { task: media, onSelect: none, onToggleSaved: none, saved: false, saving: false, saveDisabled: false, bubbleClassName: '', panelClassName: '' }),
  createElement(AdventureBackground, { overrideUrl: media.url, overrideKind: media.kind }),
  createElement(MemoryMedia, { memory: media, className: '' }),
].map((element) => /(?:src="|url\\(&quot;)(.*?)(?:"|&quot;)/.exec(renderToStaticMarkup(element))[1].replaceAll('&amp;', '&'));
`;
const STUBS: Record<string, string> = {
  '\0entry': ENTRY,
  '\0@tanstack/react-router': 'export const useLocation = () => ({ search: "" });',
  '\0@/contexts/WorldContext': 'export const useWorld = () => ({ currentWorld: null, isLoading: false });',
  '\0@/i18n/useAppI18n': 'export const useAppI18n = () => ({ t: (key) => key, language: "en" });',
};

/** Builds the three real components like a release does, so the environment is read as Vite injects it. Nothing is served or written. */
async function components(mediaOrigin: string): Promise<(media: object) => string[]> {
  process.env.VITE_ADVENTURE_MEDIA_ORIGIN = mediaOrigin;
  process.env.VITE_WORLD_ASSET_BASE_URL = 'https://world-assets.example';
  const { output } = await build({
    configFile: false, logLevel: 'error', publicDir: false, css: { postcss: {} },
    resolve: { alias: [{ find: /^@\/(?!contexts\/WorldContext$|i18n\/useAppI18n$)/u, replacement: source('') }] },
    plugins: [{ name: 'stubs', enforce: 'pre', resolveId: (id) => (`\0${id}` in STUBS ? `\0${id}` : undefined), load: (id) => STUBS[id] }],
    ssr: { noExternal: true },
    build: { ssr: true, write: false, minify: false, rolldownOptions: { input: 'entry' } },
  }) as Rolldown.RolldownOutput;
  return (await import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString('base64')}`)).show;
}

const PAGE = 'http://localhost:4173';
const ENGINE = 'http://127.0.0.1:18787';
const FILES = ['immersive-1.png', 'immersive-2.png', 'immersive-3.png', 'gen-1.png', 'gen-1.mp4'].map((name) => `/r2/intro/${name}`);
const media = (url: string) => Object.freeze({ task_id: 'task', taskId: 'task', kind: url.includes('.mp4') ? 'video' : 'image', status: 'completed', summary: 'Scene.', prompt: 'Scene.', error: null, url });
const at = (origin: string) => { (globalThis as { window?: unknown }).window = { location: { origin } }; };

test('the card, the background and the album all show the five fixed files from a local page with a declared media origin', async () => {
  const show = await components(ENGINE);
  at(PAGE);
  for (const path of FILES) {
    for (const url of [path, ENGINE + path]) assert.deepEqual(show(media(url)), Array(3).fill(PAGE + path), url);
  }
  const signed = `${ENGINE}/api/v1/adventure-media/ce5002e5-cda2-4aed-ad63-dc1c62f228bf/asset?uid=a&expires=1&signature=0`;
  for (const url of [signed, `${ENGINE}/r2/intro/gen-2.png`, `https://api.preview.anify.ai${FILES[0]}`]) assert.deepEqual(show(media(url)), Array(3).fill(url), url);
  at('https://preview.anify.ai');
  assert.deepEqual(show(media(ENGINE + FILES[0])), Array(3).fill(ENGINE + FILES[0]));
});

test('without a declared media origin nothing changes', async () => {
  const show = await components('');
  at(PAGE);
  for (const path of FILES) {
    assert.deepEqual(show(media(ENGINE + path)), Array(3).fill(ENGINE + path));
    assert.deepEqual(show(media(path)), [path, path, `https://world-assets.example${path}`]);
  }
});

test('only Preview may display fixed Preview media on its own Web origin', async () => {
  const engine = 'https://api.preview.anify.ai';
  const show = await components(engine);
  for (const page of ['https://preview.anify.ai', 'https://anify-web-preview.xsun.workers.dev']) {
    at(page);
    for (const path of FILES) {
      for (const url of [path, engine + path]) assert.deepEqual(show(media(url)), Array(3).fill(page + path));
    }
    for (const url of [engine + FILES[0] + '?signature=1', engine + '/api/v1/adventure-media/id/asset?signature=1', ENGINE + FILES[0]]) {
      assert.deepEqual(show(media(url)), Array(3).fill(url));
    }
  }
  at('https://anify.ai');
  assert.deepEqual(show(media(engine + FILES[0])), Array(3).fill(engine + FILES[0]));
});
