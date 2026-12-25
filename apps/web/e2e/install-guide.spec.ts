import { devices, expect, test, type Page } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';
import { expectNoHorizontalOverflow } from './mobile-layout-assertions';

const email = 'new-player@example.com';

async function register(page: Page) {
  await installGameApiMock(page);
  await page.route('https://identitytoolkit.googleapis.com/**', route => route.fulfill({
    json: route.request().url().includes('accounts:lookup')
      ? { users: [{ localId: 'new-player', email }] }
      : { localId: 'new-player', email, idToken: 'e30.eyJleHAiOjQxMDI0NDQ4MDB9.e30', refreshToken: 'refresh', expiresIn: '3600' },
  }));
  await page.goto('/register');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill('password');
  await page.getByRole('button', { name: 'Send verification email' }).click();
  await expect(page.getByText(`sent to ${email}`)).toBeVisible();
}

test.describe('on an iPhone', () => {
  test.use({ userAgent: devices['iPhone 15'].userAgent, viewport: { width: 320, height: 568 }, hasTouch: true });

  test('registration leads through the guide, and a refresh keeps the step and the email', async ({ page }) => {
    await register(page);
    await page.getByRole('button', { name: 'I have verified it' }).click();
    await expect(page.getByText('Tap Add to Home Screen')).toBeVisible();
    const done = page.getByRole('button', { name: 'I have added it' });
    await expect(done).toBeInViewport({ ratio: 1 });
    await expectNoHorizontalOverflow(page);

    await page.reload();
    await done.click();
    await expect(page.getByText(`sign in with ${email}`)).toBeVisible();
    await expect(page.getByText('do not share a sign-in')).toBeVisible();
    await page.reload();
    await expect(page.getByText(`sign in with ${email}`)).toBeVisible();
    expect(page.url()).not.toContain('example.com');
  });
});

test('Chrome installs with one click and moves on once the app is installed', async ({ page }) => {
  await register(page);
  await page.getByRole('button', { name: 'I have verified it' }).click();
  await expect(page.getByText('Choose Cast, save, and share')).toBeVisible();

  await page.evaluate(() => window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), {
    prompt: async () => {
      window.dispatchEvent(new Event('appinstalled'));
      return { outcome: 'accepted' };
    },
  })));
  await page.getByRole('button', { name: 'Install Anify', exact: true }).click();
  await expect(page.getByText(`sign in with ${email}`)).toBeVisible();
});
