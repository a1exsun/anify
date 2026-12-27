import { ACCOUNT, expect, test } from './local.ts';
import { path } from './player.ts';

// What a player does on this machine, as `node --run dev` starts it.

test('a wrong password is explained, and the right one leads to a new save in debug mode, which is still there after signing out', async ({ page, player }) => {
  await player.signIn(ACCOUNT[0], 'not-the-password');
  await expect(page.locator('form [aria-live]').getByText(/密码/)).toBeVisible();
  await expect(page).toHaveURL(path('/login'));

  await player.signIn(...ACCOUNT);
  await page.waitForURL(path('/landing'));
  await player.createSave();
  await expect(page.getByTestId('debug-mode-badge')).toBeVisible();

  await player.signOut();
  await page.goto('/settings');
  await page.waitForURL(path('/login'));
  await expect(player.button('中文')).toBeVisible();
  await player.signIn(...ACCOUNT);
  await expect(page.locator('#dock-explore')).toBeVisible();
});

test('a request that leaves this machine and a run without a fixed reply are noticed', async ({ page, player, untrusted }) => {
  await page.goto('/login');
  await expect(player.button('中文')).toBeVisible();
  await page.evaluate(async () => {
    await fetch('https://outside.test/').catch(() => undefined);
    await fetch('/api/codex/v1/runs', { method: 'POST', body: '{"input":"hello"}' });
  });
  expect(untrusted).toEqual(['outside: outside.test', 'no fixed reply: hello']);
  untrusted.length = 0;
});
