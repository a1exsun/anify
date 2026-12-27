import { expect } from "@playwright/test";

import { button, sitDown, standUp, test, ue } from "../../../tests/explore-ue/table.ts";
import { buildGame } from "../../build.ts";

test.use({ files: async ({}, use) => use(await buildGame("tic-tac-toe")), language: "en" });

test("plays a game against the computer, another one, and leaves", async ({ page, warnings }, testInfo) => {
  await sitDown(page);
  const cells = ue(page).locator("#table button");
  await expect(cells).toHaveCount(9);
  await expect(page.getByTestId("table-status")).toHaveText("Your turn: tap an empty square.");
  // A single opponent sits opposite.
  expect((await ue(page).getByText("Computer", { exact: true }).boundingBox())!.y).toBeLessThan(844 * 0.15);
  await cells.first().click();
  await expect(cells).toHaveCount(7);
  await page.screenshot({ path: testInfo.outputPath("table.png") });
  await expect(async () => {
    if (await button(page, "Play again").isVisible()) return;
    await cells.first().click({ timeout: 500 });
    throw new Error("The game goes on.");
  }).toPass({ timeout: 30_000, intervals: [100] });
  await button(page, "Play again").click();
  await expect(cells).toHaveCount(9);
  expect(warnings).toEqual([]);
  await button(page, "Leave").click();
  await standUp(page, /Confirm exit/);
});
