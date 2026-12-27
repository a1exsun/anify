import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { chromium, expect } from '@playwright/test';

const PORT = Number(process.env.ANIFY_LOCAL_TEST_PORT ?? 6110) + 30;
const studio = `http://localhost:${PORT + 1}`;
const api = `http://localhost:${PORT + 2}`;
const account = { email: 'player@anify.test', password: 'anify-local' };

test('a world that is written and published in Studio can be played at once', async (t) => {
  const local = spawn(process.execPath, [fileURLToPath(new URL('main.ts', import.meta.url)), '--port', String(PORT), '--reset'], { stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(async () => {
    local.kill('SIGINT');
    if (local.exitCode === null) await once(local, 'exit');
  });
  for await (const line of createInterface(local.stdout)) if (line.includes('Ctrl+C')) break;
  const browser = await chromium.launch({ args: ['--mute-audio'] });
  t.after(() => browser.close());

  const page = await browser.newPage();
  await page.goto(`${studio}/sign-in`);
  await page.getByLabel('Email').fill(account.email);
  await page.getByRole('textbox', { name: 'Password' }).fill(account.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Create world' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox').first().fill('Test town');
  await dialog.getByRole('button', { name: /Create/ }).click();
  await expect(dialog).toBeHidden();

  const both = async (field: string) => {
    await page.getByRole('tabpanel', { name: `${field} 中文` }).getByRole('textbox').fill('文字');
    await page.getByRole('tablist', { name: `${field} language` }).getByRole('tab', { name: 'EN' }).click();
    await page.getByRole('tabpanel', { name: `${field} English` }).getByRole('textbox').fill('Text');
  };
  const save = async () => {
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByText('No unsaved changes.')).toBeVisible();
  };
  const form = page.getByRole('main');
  await page.goto(`${studio}/content?dimension=metadata:world`);
  await both('Description');
  await page.getByRole('switch', { name: 'Available' }).click();
  const worldId = await form.locator('input').first().inputValue();
  await save();
  for (const [id, type, other] of [['town', 'town', 'woods'], ['woods', 'adventure', 'town']] as const) {
    await page.goto(`${studio}/content?dimension=metadata:areas`);
    await page.getByRole('button', { name: 'Add Location' }).click();
    await both('Name');
    await form.getByRole('combobox').first().click();
    await page.getByRole('option', { name: type, exact: true }).click();
    await form.getByPlaceholder('one ID per line').nth(1).fill(other);
    await form.locator('input').first().fill(id);
    await save();
  }
  await page.getByRole('button', { name: 'Publish to Engine' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('Revision 4 published')).toBeVisible();

  const { idToken } = await (await fetch(`${api}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=local`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...account, returnSecureToken: true }),
  })).json() as { idToken: string };
  const engine = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(`${api}/engine/api/v1/player/${path}`, {
      method, body: JSON.stringify(body),
      headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    });
    assert.equal(response.status, 200, `${path}: ${await response.clone().text()}`);
    return response.json() as Promise<any>;
  };
  await engine('POST', 'save', { name: 'Tester', language: 'en' });
  const { companion } = await engine('POST', 'companions', { name: 'Friend', description: 'Comes along.' });
  const active = { worldId, companionId: companion.id };
  await engine('POST', 'adventure/enter', { ...active, language: 'en' });
  await engine('POST', 'action', { active, command: 'explore.enter woods' });
  const { game } = (await engine('GET', 'save')).record;
  assert.deepEqual([game.worldId, game.currentAreaId], [worldId, 'woods']);
});
