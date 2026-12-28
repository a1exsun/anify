import { expect, type Page } from '@playwright/test';

/** For `test.use`: Chromium itself resolves nothing but loopback, so even a request that skips routing cannot leave. */
export const loopbackOnly = {
  serviceWorkers: 'block' as const,
  launchOptions: { args: ['--mute-audio', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'] },
};

export async function openEntry(page: Page) {
  await page.getByTestId('host-open').click();
  await expect(page.getByTestId('adventure-entry')).toHaveAttribute('aria-busy', 'false');
}

/** Who comes along, by the ID of the published character. */
export const chooseCharacter = (page: Page, id: string) => page.getByTestId(`adventure-entry-character-${id}`).click();

export async function enterWorld(page: Page, world: string) {
  await page.getByTestId(`adventure-entry-world-${world}`).click();
  await page.getByTestId('adventure-entry-enter').click();
}

/** From the adventure page to its list of worlds. */
export async function openWorlds(page: Page) {
  await page.getByTestId('adventure-quick-actions-toggle').click();
  await page.getByTestId('adventure-worlds').click();
  await expect(page.getByTestId('adventure-entry')).toHaveAttribute('aria-busy', 'false');
}

/** Another route without a new document. */
export const openRoute = (page: Page, path: string) => page.evaluate((to) => window.history.pushState({}, '', to), path);

/** Another account signs in without a new document. */
export const switchUser = (page: Page, uid: string) => page.evaluate((next) => (window as unknown as { __switchUser: (uid: string) => void }).__switchUser(next), uid);
