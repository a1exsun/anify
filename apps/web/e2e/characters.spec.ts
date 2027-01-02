import { readFileSync } from 'node:fs';

import type { ListedCharacter } from '@anify/module-contract/character';
import { expect, test } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';
import { storeLanguage } from './fixtures/page';
import { createBaseSave } from './fixtures/save';
import { expectLocatorInViewport, expectNoHorizontalOverflow } from './mobile-layout-assertions';

test.use({ hasTouch: true, isMobile: true });

const characters = ['lyra', 'lynn', 'thera'].map((id): ListedCharacter => {
  const { persona: _, ...card } = JSON.parse(readFileSync(new URL(`../../../characters/${id}/character.json`, import.meta.url), 'utf8')) as ListedCharacter & { persona: string };
  return { ...card, portrait: `/r2/${id}.webp`, model: null };
});

for (const [language, width, height] of [['zh', 390, 844], ['en', 320, 568]] as const) {
  test(`a player finds a character from the Dock and takes them home, in ${language} on ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await storeLanguage(page, language);
    await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town', language }), characters });
    await page.route('**/r2/*.webp', (route) => route.fulfill({ contentType: 'image/webp', body: readFileSync(new URL(`../../../characters/${new URL(route.request().url()).pathname.slice(4, -5)}/portrait.webp`, import.meta.url)) }));
    await page.goto('/');
    await page.getByTestId('bottom-nav-root').getByRole('link', { name: language === 'zh' ? '角色广场' : 'Characters' }).tap();

    const create = page.locator('a[href="/create/characters"]');
    await expectLocatorInViewport(create, 'way to creating');
    const cards = page.getByRole('listitem').getByRole('button');
    await expect(cards).toHaveCount(3);
    await expectNoHorizontalOverflow(page);

    const thera = characters[2];
    await cards.filter({ hasText: thera.name[language] }).tap();
    const panel = page.getByTestId('game-overlay-panel');
    await expect(panel.getByText(thera.greeting[language], { exact: true })).toBeVisible();
    await panel.getByRole('button', { name: language === 'zh' ? '让 TA 陪伴我' : 'Keep me company' }).tap();
    await expect(page).toHaveURL(/:\d+\/$/u);
    await expect(page.locator('.character-wrapper img')).toHaveAttribute('src', '/r2/thera.webp');
  });
}

test('the characters come after one press when they could not be read', async ({ page }) => {
  await installGameApiMock(page, { characters });
  let away = true;
  await page.route('**/api/v1/characters', (route) => away ? route.fulfill({ status: 400, json: { error: 'x' } }) : route.fallback());
  await page.goto('/characters');
  await expect(page.getByRole('alert')).toHaveText('The characters could not be loaded.');
  away = false;
  await page.getByRole('button', { name: 'Retry', exact: true }).tap();
  await expect(page.getByRole('listitem')).toHaveCount(3);
});
