import { expect, test } from '@playwright/test';
import type { CoreSaveData } from '@/types/engine';

import { createRemoteRecord, installGameApiMock } from './fixtures/gameApiMock';
import { createBaseSave } from './fixtures/save';
import { e2eWorld } from './fixtures/world';

test('home renders Engine status values even when they differ from metadata and local formulas', async ({ page }) => {
  const save = createBaseSave({ currentAreaId: 'town' });
  const record = createRemoteRecord(save);
  (record.game as CoreSaveData).characterStats.levelProgress = 73;
  await installGameApiMock(page, { initialSave: save });
  await page.route('**/api/v1/player/save', (route) => route.fulfill({
    json: { initialized: true, record },
  }));
  await page.route((url) => /^\/api\/v1\/worlds\/[^/]+\/metadata$/.test(url.pathname), (route) => route.fulfill({
    json: {
      ...e2eWorld,
      characterAffection: { lynn: { level: 42, progress: 37 }, lyra: { level: 42, progress: 37 } },
    },
  }));
  await page.route('**/api/v1/home/scenes?*', (route) => route.fulfill({ json: { scenes: [] } }));

  await page.goto('/');
  await expect(page.locator('.home-container .lucide-heart + span')).toHaveText('42');
  await expect(page.locator('.home-container .from-yellow-400')).toHaveAttribute('style', /width: 73%/);
  await expect(page.locator('.home-container .from-pink-400')).toHaveAttribute('style', /width: 37%/);
});
