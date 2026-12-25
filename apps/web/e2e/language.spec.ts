import { expect, test } from '@playwright/test';

import { installGameApiMock } from './fixtures/gameApiMock';

for (const language of ['en', 'zh'] as const) {
  test(`the gallery describes its pictures in ${language}`, async ({ page }) => {
    const wrong = language === 'zh' ? /AI-generated|^Video$|^Close$/ : /\p{Script=Han}/u;
    await page.addInitScript((value) => localStorage.setItem('anify-settings', JSON.stringify({ state: { display: { language: value } }, version: 0 })), language);
    await installGameApiMock(page);
    await page.goto('/gallery');
    const pictures = page.locator('section img');
    await expect(pictures).toHaveCount(12);
    for (const picture of await pictures.all()) await expect(picture).toHaveAccessibleName(/^AI[- ]/);
    await pictures.first().click();
    await expect(page.getByRole('button', { name: language === 'zh' ? '关闭' : 'Close', exact: true })).toBeVisible();
    await expect(page.getByText(language === 'zh' ? '视频' : 'Video', { exact: true })).toBeVisible();
    await expect(page.getByAltText(wrong).or(page.getByLabel(wrong)).or(page.locator('main').getByText(wrong))).toHaveCount(0);
  });
}
