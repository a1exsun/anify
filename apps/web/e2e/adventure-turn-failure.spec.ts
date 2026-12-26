import { expect, test, type Locator } from '@playwright/test';

import { storeLanguage } from './fixtures/page';
import { createBaseSave } from './fixtures/save';
import { Shell } from './fixtures/shell';

const unavailable = 'AI 服务暂时不可用，请重试。';
const story = '喷泉后的小门开了。';

test('a failed turn shows its choice once however often it is retried, and still says so after reopening', async ({ page }) => {
  let fails = true;
  const shell = new Shell(createBaseSave({ language: 'zh' }), (run) => {
    if (fails) run.error = 'RUN_PROVIDER_UNAVAILABLE';
    else {
      run.text = story;
      shell.save.adventure!.turnCount++;
    }
  });
  shell.opening = '你来到喷泉边。';
  const choice = shell.save.adventure!.choices[0];
  await storeLanguage(page, 'zh');
  await shell.install(page);
  await page.goto('/adventure');
  const transcript = page.getByTestId('adventure-message');
  const button = page.getByTestId('adventure-choice-0');
  for (let runs = 1; runs <= 3; runs++) {
    await button.click();
    await expect.poll(() => shell.posts.length).toBe(runs);
    await expect(button).toBeEnabled();
    await expect(transcript).toContainText(['你来到喷泉边。', choice, unavailable]);
    await expect(transcript).toHaveCount(3);
  }

  await page.reload();
  await expect(transcript).toContainText(['你来到喷泉边。', choice, unavailable]);
  await expect(transcript).toHaveCount(3);
  await expect(button).toBeEnabled();
  expect(shell.posts).toHaveLength(3);

  // The page brings the retried choice to the middle like any other new input.
  fails = false;
  shell.hold = true;
  await button.click();
  await expect(transcript).toHaveCount(2);
  const middle = async (part: Locator) => { const box = (await part.boundingBox())!; return box.y + box.height / 2; };
  await expect.poll(async () => Math.abs(await middle(transcript.nth(1)) - await middle(page.getByTestId('adventure-history')))).toBeLessThan(2);
  shell.active!.finish();
  shell.hold = false;
  await expect(transcript).toContainText(['你来到喷泉边。', choice, story]);
  await expect(transcript).toHaveCount(3);
  await page.reload();
  await expect(transcript).toContainText(['你来到喷泉边。', choice, story]);
  await expect(transcript).toHaveCount(3);

  // The same choice in a later turn is a new one.
  await button.click();
  await expect(transcript).toContainText(['你来到喷泉边。', choice, story, choice, story]);
});
