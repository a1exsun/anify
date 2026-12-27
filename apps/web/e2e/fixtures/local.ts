import type { Page } from '@playwright/test';

import { e2eUser } from './auth';

const STATES = [
  { id: 'new', title: { zh: '新玩家', en: 'New player' }, path: '/' },
  { id: 'home', title: { zh: '首页', en: 'Home' }, path: '/' },
  { id: 'chat', title: { zh: '聊天', en: 'Chat' }, path: '/?mode=chat' },
  { id: 'apartment', title: { zh: '公寓', en: 'Apartment' }, path: '/explore' },
  { id: 'prologue', title: { zh: '序章', en: 'Prologue' }, path: '/adventure' },
  { id: 'battle', title: { zh: '战斗', en: 'Battle' }, path: '/battle' },
  { id: 'ending', title: { zh: '结局', en: 'Ending' }, path: '/adventure' },
  { id: 'adventure', title: { zh: '冒险', en: 'Adventure' }, path: '/adventure' },
];
const EVENTS = [
  { n: 1, at: '2026-12-27T10:00:00.000Z', kind: 'run', name: 'anify-gm', ms: 2210, ok: true, detail: '' },
  { n: 2, at: '2026-12-27T10:00:01.000Z', kind: 'tool', name: 'anify_begin_operation', ms: 41, ok: true, detail: '' },
  { n: 3, at: '2026-12-27T10:00:02.000Z', kind: 'tool', name: 'anify_gm_commit', ms: 133, ok: false, detail: 'STALE_REVISION' },
  { n: 4, at: '2026-12-27T10:00:03.000Z', kind: 'error', name: 'engine', ms: 0, ok: false, detail: 'The world is not published.' },
];

/** The gateway of the local start: the states it can go back to and what it has seen. Returns the jumps, in order. */
export async function installLocalGateway(page: Page, { current = null as string | null, account = { email: e2eUser.email as string, password: 'synthetic' } } = {}): Promise<string[]> {
  const jumps: string[] = [];
  let state = current;
  await page.route('**/__local/**', (route) => {
    const url = new URL(route.request().url());
    const id = url.pathname.split('/')[3];
    if (url.pathname === '/__local/account') return route.fulfill({ json: account });
    if (url.pathname === '/__local/events') {
      const after = Number(url.searchParams.get('after'));
      return route.fulfill({ json: { next: EVENTS.length, events: EVENTS.filter(({ n }) => n > after) } });
    }
    if (!id) return route.fulfill({ json: { states: STATES, current: state } });
    if (route.request().method() !== 'POST') return route.fulfill({ status: 405 });
    state = id;
    jumps.push(id);
    return route.fulfill({ json: { path: STATES.find((candidate) => candidate.id === id)!.path } });
  });
  return jumps;
}

/** Real Firebase instead of the account of the test mode. */
export const useRealAccounts = (page: Page) => page.route((url) => url.pathname === '/src/lib/e2e-mode.ts', (route) => (
  route.fulfill({ contentType: 'text/javascript', body: 'export const isE2EMode = () => false;' })
));
