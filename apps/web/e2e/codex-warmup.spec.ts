import { expect, test } from '@playwright/test';
import { installGameApiMock } from './fixtures/gameApiMock';

test('warms once on a signed-in settings visit without blocking navigation or reporting warmup failures', async ({ page }) => {
  await installGameApiMock(page);
  await page.route('**/api/v1/home/scenes?*', route => route.fulfill({ json: { scenes: [] } }));
  let requests = 0;
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/codex/ready', async route => {
    requests += 1;
    expect(route.request().headers().authorization).toBe('Bearer local-e2e-token');
    await pending;
    await route.fulfill({ status: 503, json: { error: 'Warmup unavailable' } });
  });

  try {
    await page.goto('/settings');
    await expect(page.getByRole('button', { name: 'Developer' })).toBeVisible();
    await expect.poll(() => requests).toBe(1);
    const response = page.waitForResponse('**/api/codex/ready');
    release();
    await response;
    await expect(page.getByText('/api/codex/ready', { exact: true })).toHaveCount(0);

    await page.getByTestId('bottom-nav-root').locator('a[href="/me"]').click();
    await expect(page).toHaveURL(/\/me$/u);
    expect(requests).toBe(1);

    await page.reload();
    await expect.poll(() => requests).toBe(2);
  } finally {
    release();
  }
});

test('also warms on routes outside the main authenticated layout', async ({ page }) => {
  let requests = 0;
  await page.route('**/api/codex/ready', route => {
    requests += 1;
    return route.fulfill({ json: { ok: true, availablePlugins: ['anify-gm'] } });
  });
  await page.goto('/authorize');
  await expect.poll(() => requests).toBe(1);
});
