import type { Page } from '@playwright/test';

import type { CreateCodexRunRequest } from '../../src/lib/codex-shell/types';

/** `VITE_ADVENTURE_MEDIA_ORIGIN` of playwright.config.ts. */
export const MEDIA_ORIGIN = 'https://assets.test';

/** Settings that this device kept from an earlier visit. What the page stores itself survives a reload. */
export async function storeSettings(page: Page, state: object): Promise<void> {
  await page.addInitScript((settings) => {
    // This also runs in frames, and an error document in one has no storage.
    if (window === window.top && !localStorage.getItem('anify-settings')) localStorage.setItem('anify-settings', JSON.stringify({ state: settings, version: 0 }));
  }, state);
}

export const storeLanguage = (page: Page, language: string) => storeSettings(page, { display: { language } });

/** The bodies of all POST requests to `path`, in order. The list grows while the page runs. */
function postsTo<T>(page: Page, path: string): T[] {
  const bodies: T[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === path) bodies.push(request.postDataJSON() as T);
  });
  return bodies;
}

export const runsOf = (page: Page) => postsTo<CreateCodexRunRequest>(page, '/api/codex/v1/runs');

export const commandsOf = (page: Page) => postsTo<{ command: string }>(page, '/api/v1/player/action');

/** The paths of all DELETE requests, in order. */
export function deletesOf(page: Page): string[] {
  const paths: string[] = [];
  page.on('request', (request) => { if (request.method() === 'DELETE') paths.push(new URL(request.url()).pathname); });
  return paths;
}

/** Replaces the Firebase client of the development server with one that has this account, or none. */
export async function useFirebaseUser(page: Page, user: { email?: string; emailVerified: boolean } | null): Promise<void> {
  await page.route((url) => url.pathname === '/src/firebase.ts', (route) => route.fulfill({ contentType: 'text/javascript', body: `
    const user = ${user ? `{ uid: 'synthetic', refreshToken: 'synthetic', getIdToken: async () => 'synthetic', ...${JSON.stringify(user)} }` : 'null'};
    export const auth = { currentUser: user, authStateReady: async () => {}, onAuthStateChanged: (next) => { queueMicrotask(() => next(user)); return () => {}; }, onIdTokenChanged: () => () => {} };
    export const appleProvider = {}, firestore = {}, googleProvider = {}, storage = {};
  ` }));
}

export const PICTURE = {
  contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2ioAAAAASUVORK5CYII=', 'base64'),
};
