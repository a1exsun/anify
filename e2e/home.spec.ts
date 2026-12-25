import type { Page } from '@playwright/test'
import { homeURL } from '../playwright.config.ts'
import { expect, test } from './guard.ts'

// The docks and the panel frame of the original app. The pages and the content of the panels have not moved yet.
test.use({ baseURL: homeURL, locale: 'zh-CN' })
const bottom = (page: Page) => page.getByTestId('bottom-nav-root')
const top = (page: Page) => page.getByTestId('game-top-nav-root')
const panel = (page: Page) => page.getByRole('dialog')
const gold = (page: Page, name: string) => expect(page.getByRole('link', { name, exact: true }).locator('svg')).toHaveCSS('stroke', /dock-icon-gradient-active/)

test.beforeEach(({ page }) => { page.on('pageerror', (error) => { throw error }) })

test('the bottom dock leads to its pages in the original order and marks the current one', async ({ page }) => {
  await page.goto('/')
  await expect(bottom(page).locator('a, button')).toHaveCount(5)
  expect(await bottom(page).locator('a, button').evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')))).toEqual(['首页', '回忆', '探索', '我', '设置'])
  await gold(page, '首页')
  for (const [name, path] of [['回忆', '/memories'], ['我', '/me'], ['设置', '/settings'], ['首页', '/']] as const) {
    await page.getByRole('link', { name, exact: true }).click()
    await expect(page).toHaveURL(homeURL + path)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name)
    await gold(page, name)
    await expect(page.locator('[style*="dock-icon-gradient-active"]')).toHaveCount(1)
  }
  await expect(bottom(page)).toHaveCSS('opacity', '1')
  for (const one of await bottom(page).locator('a, button').all()) await expect(one).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
})

test('the middle button plays the exit first, and the top dock leads back', async ({ page }) => {
  await page.goto('/')
  await expect(bottom(page)).toHaveCSS('opacity', '1')
  await bottom(page).getByRole('button', { name: '探索' }).click()
  await expect(page).toHaveURL(`${homeURL}/explore`)
  await expect(bottom(page)).toHaveCount(0)
  await expect(top(page)).toHaveCSS('opacity', '1')
  // By keyboard as well.
  await top(page).getByRole('button', { name: '首页' }).press('Enter')
  await expect(page).toHaveURL(`${homeURL}/`)
  await expect(bottom(page)).toBeVisible()
})

test('every button of the top dock opens its panel, which closes by its button and beside it', async ({ page }) => {
  await page.goto('/explore')
  await expect(top(page)).toHaveCSS('opacity', '1')
  for (const name of ['角色', '背包', '任务', '地图']) {
    const button = top(page).getByRole('button', { name })
    await button.click()
    await expect(panel(page)).toHaveAccessibleName(name)
    await expect(button.locator('svg')).toHaveCSS('stroke', /game-dock-gradient/)
    await expect(panel(page)).toHaveCSS('opacity', '1')
    const box = (await panel(page).boundingBox())!, { width, height } = page.viewportSize()!
    expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(width); expect(box.y).toBeGreaterThanOrEqual(0); expect(box.y + box.height).toBeLessThanOrEqual(height)
    // The frame itself does not close it.
    await panel(page).getByText('这部分还没有从原版迁入。').click()
    if (name === '背包') await page.mouse.click(width / 2, height - 5)
    else await panel(page).getByRole('button', { name: '关闭' }).click()
    await expect(panel(page)).toHaveCount(0)
    await expect(button.locator('svg')).not.toHaveCSS('stroke', /game-dock-gradient/)
  }
})
