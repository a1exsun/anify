import { expect, test, type Page } from '@playwright/test';

import { holdFade } from './fixtures/fade';
import { installGameApiMock } from './fixtures/gameApiMock';
import { createBaseSave } from './fixtures/save';

async function open(page: Page, kind: 'refusal' | 'error', id: string) {
  await installGameApiMock(page, { initialSave: createBaseSave() });
  await page.goto('/adventure');
  await expect(page.getByTestId('adventure-page')).toBeVisible({ timeout: 30_000 });
  const app = await page.evaluateHandle(async ([refusals, errors, kind]) => {
    const { showRefusal, dismissRefusal } = await import(refusals) as typeof import('../src/adventure-entry/refusal-notice');
    const { report, dismiss } = (await import(errors) as typeof import('../src/stores/globalRequestErrorStore')).useGlobalRequestErrorStore.getState();
    return kind === 'refusal'
      ? { show: () => showRefusal('e2e-user', 'shellBusy'), close: dismissRefusal }
      : { show: () => report({ status: 500 }), close: dismiss };
  }, ['/src/adventure-entry/refusal-notice.ts', '/src/stores/globalRequestErrorStore.ts', kind] as const);
  return { app, notice: page.getByTestId(id) };
}

for (const { kind, id } of [
  { kind: 'refusal', id: 'adventure-refusal-notice' },
  { kind: 'error', id: 'global-request-error' },
] as const) {
  test(`the ${kind} notice keeps its place while it fades, and its frame leaves with it`, async ({ page }) => {
    const { app, notice } = await open(page, kind, id);
    const frame = page.locator('.notice-frame');
    await app.evaluate(({ show }) => show());
    await expect(notice).toBeVisible();
    // Only the frame can scroll the notice, so without it the notice would jump back.
    await frame.evaluate((element) => { element.scrollTop = 30; });
    const place = await notice.boundingBox();
    const fade = await holdFade(notice, 100);
    await app.evaluate(async ({ close }, { held }) => { close(); await held; }, fade);
    expect(await notice.boundingBox()).toEqual(place);
    await fade.evaluate(async ({ held }) => (await held).play());
    await expect(notice).toHaveCount(0);
    await expect(frame).not.toHaveClass(/notice-frame--scroll/u);
  });

  test(`the ${kind} notice that comes back just as it has faded still leaves the page when it is closed`, async ({ page }) => {
    const { app, notice } = await open(page, kind, id);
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
