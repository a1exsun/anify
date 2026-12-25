import { execFileSync } from 'node:child_process'
import type { Page } from '@playwright/test'
import { expect, test } from './guard.ts'

const passed = '版本一致，页面和服务器来自同一次构建。'
const failed = '无法核对版本。请检查网络，然后重新核对。'

async function expectFits(page: Page) {
  const { content, view } = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, view: document.documentElement.clientWidth }))
  expect(content, 'page width').toBeLessThanOrEqual(view)
}

test('the built page reports the commit under test', async ({ page, request }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  await page.goto('/')
  await expect(page.getByRole('status')).toHaveText(passed)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('工程验证页')
  await expect(page.getByRole('main')).toContainText('UE 场景都还没有接入')
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  const served = await (await request.get('/version.json')).json()
  expect(served.commit).toBe(head)
  await expect(page.locator('#commit')).toHaveText(head.slice(0, 12))
  await expect(page.locator('#source')).toHaveText(served.dirty ? '含未提交的改动' : '与提交一致')
  expect(errors).toEqual([])
})

test('the layout fits, also with doubled text and after rotation', async ({ page }) => {
  await page.goto('/')
  const button = page.getByRole('button', { name: '重新核对' })
  await expect(button).toBeInViewport({ ratio: 1 })
  const box = (await button.boundingBox())!
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
  await expectFits(page)

  const { width, height } = page.viewportSize()!
  await expect(page.locator('#viewport')).toContainText(height > width ? '竖屏' : '横屏')
  await page.setViewportSize({ width: height, height: width })
  await expect(page.locator('#viewport')).toContainText(height > width ? '横屏' : '竖屏')
  await expectFits(page)
  await page.setViewportSize({ width, height })

  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  await expectFits(page)
  await button.click()
  await expect(page.getByRole('status')).toHaveText(passed)
})

test('the check works from the keyboard with a visible focus ring', async ({ page, browserName }) => {
  await page.goto('/')
  await expect(page.getByRole('status')).toHaveText(passed)
  await page.route('/version.json', (route) => route.abort())
  // Safari on macOS reaches buttons with Option+Tab unless full keyboard access is on.
  await page.keyboard.press(browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab')
  const button = page.getByRole('button', { name: '重新核对' })
  await expect(button).toBeFocused()
  await expect(button).toHaveCSS('outline-style', 'solid')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status')).toHaveText(failed)
})

const valid = { version: '0.1.0', commit: '0'.repeat(40), dirty: false }
const faults = {
  'a missing file': { status: 404, body: '' },
  'a server error': { status: 500, body: JSON.stringify(valid) },
  'broken JSON': { status: 200, body: '{' },
  'a missing field': { status: 200, body: JSON.stringify({ version: valid.version }) },
}

for (const [name, response] of Object.entries(faults)) {
  test(`recovers after ${name}`, async ({ page }) => {
    await page.route('/version.json', (route) => route.fulfill(response))
    await page.goto('/')
    await expect(page.getByRole('status')).toHaveText(failed)
    await page.unroute('/version.json')
    await page.getByRole('button', { name: '重新核对' }).click()
    await expect(page.getByRole('status')).toHaveText(passed)
  })
}

test('recovers after going offline', async ({ page, context }) => {
  await page.goto('/')
  await expect(page.getByRole('status')).toHaveText(passed)
  await context.setOffline(true)
  await page.getByRole('button', { name: '重新核对' }).click()
  await expect(page.getByRole('status')).toHaveText(failed)
  await context.setOffline(false)
  await page.getByRole('button', { name: '重新核对' }).click()
  await expect(page.getByRole('status')).toHaveText(passed)
})

test('a server that never answers ends in a failure', async ({ page }) => {
  await page.clock.install()
  await page.route('/version.json', () => {})
  await page.goto('/')
  await expect(page.getByRole('status')).toHaveText('正在核对版本…')
  await page.clock.fastForward(8000)
  await expect(page.getByRole('status')).toHaveText(failed)
})

test('another build on the server is reported as a mismatch', async ({ page }) => {
  await page.route('/version.json', (route) => route.fulfill({ json: valid }))
  await page.goto('/')
  await expect(page.getByRole('status')).toHaveText('版本不一致，页面可能是旧的。请刷新页面。')
})

test('unknown paths are 404 and never the page', async ({ request }) => {
  expect((await request.get('/missing')).status()).toBe(404)
})

test('the page policy stops outside requests before they are sent', async ({ page }) => {
  await page.goto('/')
  const directive = await page.evaluate(() => new Promise<string>((resolve) => {
    document.addEventListener('securitypolicyviolation', (event) => resolve(event.effectiveDirective), { once: true })
    fetch('https://outside.invalid/').catch(() => {})
  }))
  expect(directive).toBe('connect-src')
})

test('the outbound guard notices a page without that policy', async ({ page, outbound }) => {
  await page.route('/bare', (route) => route.fulfill({ contentType: 'text/html', body: '<title>bare</title>' }))
  await page.goto('/bare')
  await page.evaluate(() => fetch('https://outside.invalid/').catch(() => {}))
  expect(outbound.splice(0)).toEqual(['https://outside.invalid/'])
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })
  test('the page still explains itself', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('status')).toHaveText('版本尚未核对，需要启用 JavaScript。')
    await expect(page.getByRole('button', { name: '重新核对' })).toBeDisabled()
    await expect(page.getByRole('heading', { name: '这个页面的范围' })).toBeVisible()
  })
})
