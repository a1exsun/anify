import { expect } from "@playwright/test";

import { button, sitDown, standUp, test, ue } from "../../../tests/explore-ue/table.ts";
import { buildGame } from "../../build.ts";

// The same short match every time. Only the clock of the game runs faster, and not so fast that its messages count as a flood.
// It goes into the file of the game, because an init script does not reach a sandboxed frame in WebKit.
const FAST = `{ const wait = setTimeout;
  window.setTimeout = (run, delay) => wait(run, delay / 6);
  crypto.getRandomValues = (values) => values.fill(62); }\n`;

test.use({ files: async ({}, use) => {
  const files = await buildGame("riichi-3d");
  await use(files.set("game.js", Buffer.concat([Buffer.from(FAST), files.get("game.js")!])));
} });

test("plays a whole match and returns to the apartment", async ({ page, warnings }, testInfo) => {
  await sitDown(page);
  const panel = page.getByTestId("table-panel");
  await expect(panel).toContainText("一局东风");
  await page.screenshot({ path: testInfo.outputPath("welcome.png") });
  await button(page, "规则").click();
  await expect(panel).toContainText("再点一次就打出");
  await button(page, "关闭规则").click();
  await button(page, "开始对局").click();
  await button(page, "不鸣牌：关").click();
  await expect(button(page, "不鸣牌：开")).toBeVisible();
  await expect(page.getByTestId("table-status")).toContainText("轮到你");
  await ue(page).locator("#table button.hand").last().click();
  await expect(ue(page).locator("#table button.hand[aria-pressed=true]")).toHaveCount(1);
  await page.screenshot({ path: testInfo.outputPath("table.png") });

  // From here on the player always discards the tile that was drawn, and goes on after each hand.
  await ue(page).locator("#table").evaluate((table) => {
    let last = "";
    setInterval(() => {
      const drawn = table.querySelector<HTMLElement>('button[data-hand="13"]');
      const now = drawn ? `${drawn.dataset.id} ${drawn.ariaPressed}` : "";
      if (now !== last) drawn?.click();
      last = now;
    }, 40);
  });
  for (let hand = 1; hand <= 4; hand += 1) {
    await expect(panel).toBeVisible({ timeout: 40_000 });
    await expect(panel.getByRole("row")).toHaveCount(5);
    if (hand === 1) await page.screenshot({ path: testInfo.outputPath("result.png") });
    await button(page, "继续").click();
    if (hand < 4) await expect(panel).toHaveCount(0);
  }
  await expect(panel.getByRole("heading", { name: /^终局：你是第 [1-4] 名$/ })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("final.png") });
  expect(warnings).toEqual([]);
  await button(page, /^离开$/).last().click();
  await standUp(page, /确认退出/);
});

test("a whole hand with nothing but the keyboard", async ({ page }) => {
  await sitDown(page);
  const panel = page.getByTestId("table-panel"), table = ue(page).locator("#table"), pass = button(page, /^过$/);
  const press = async (...keys: string[]) => { for (const key of keys) await page.keyboard.press(key); };
  await expect(panel).toBeVisible();
  await press("Enter", "Enter");
  await expect(panel).toHaveCount(0);
  // Down to the buttons, so that nobody asks for a call.
  await expect(page.getByTestId("table-status")).toContainText("轮到你");
  await press("ArrowDown", "Enter");
  await expect(button(page, "不鸣牌：开")).toBeVisible();
  await expect(async () => {
    if (await panel.isVisible()) return;
    if (await pass.isVisible()) await press("ArrowDown", "ArrowLeft", "Enter");
    // To the tile that was drawn. Enter raises it, and once more discards it.
    else if (await table.locator('button[data-hand="13"]').count()) {
      await press("ArrowLeft");
      if (await table.locator('button[data-hand="13"][style*="solid"]').count()) await press("Enter", "Enter");
    }
    throw new Error("The hand goes on.");
  }).toPass({ timeout: 60_000, intervals: [20] });
  await expect(panel.getByRole("row")).toHaveCount(5);
  await press("Enter", "Enter");
  await expect(panel).toHaveCount(0);
});

test.describe("on a page in English", () => {
  test.use({ language: "en", locale: "zh-CN" });
  test("speaks English from the first panel to the table", async ({ page }) => {
    await sitDown(page);
    await expect(page.getByTestId("table-panel")).toContainText("Riichi for four");
    await button(page, "Start").click();
    await expect(button(page, "No calls: off")).toBeVisible();
    await expect(page.getByTestId("table-status")).toContainText("East");
  });
});
