import { expect, test } from '@playwright/test';

import { holdFade } from './fixtures/fade';
import { installGameApiMock } from './fixtures/gameApiMock';
import { createBaseSave } from './fixtures/save';

for (const { kind, id } of [
  { kind: 'refusal', id: 'adventure-refusal-notice' },
  { kind: 'error', id: 'global-request-error' },
] as const) {
  test(`the ${kind} notice that comes back just as it has faded still leaves the page when it is closed`, async ({ page }) => {
    await installGameApiMock(page, { initialSave: createBaseSave() });
    await page.goto('/adventure');
    await expect(page.getByTestId('adventure-page')).toBeVisible({ timeout: 30_000 });
    const notice = page.getByTestId(id);
    const app = await page.evaluateHandle(async ([refusals, errors, kind]) => {
      const { showRefusal, dismissRefusal } = await import(refusals) as typeof import('../src/adventure-entry/refusal-notice');
      const { report, dismiss } = (await import(errors) as typeof import('../src/stores/globalRequestErrorStore')).useGlobalRequestErrorStore.getState();
      return kind === 'refusal'
        ? { show: () => showRefusal('e2e-user', 'shellBusy'), close: dismissRefusal }
        : { show: () => report({ status: 500 }), close: dismiss };
    }, ['/src/adventure-entry/refusal-notice.ts', '/src/stores/globalRequestErrorStore.ts', kind] as const);
    await app.evaluate(({ show }) => show());
    await expect(notice).toBeVisible();

    // A server can answer at any moment, so also in the one in which the fade ends.
    // Well into the fade of 600 ms, as an animation that has only just begun ends in another way.
    await app.evaluate(async ({ show, close }, fade) => {
      close();
      (await fade.held).finish();
      show();
    }, await holdFade(notice, 100));
    await page.waitForTimeout(300);
    await expect(notice).toBeVisible();
    await app.evaluate(({ close }) => close());
    // An invisible notice would take every press on the bar below it.
    await expect(notice).toHaveCount(0);
  });
}
