import type { Locator, Page } from '@playwright/test'
import { d20 } from '../packages/core/src/index.ts'
import { expect, test } from './guard.ts'

const key = 'anify-open:starter'
const seedFor = (wanted: (die: number) => boolean) => { let seed = 0; while (!wanted(d20(seed, 0))) seed += 1; return seed }
const lucky = seedFor((die) => die >= 12)
const unlucky = seedFor((die) => die < 9)
const saved = seedFor((die) => die >= 9 && die < 12)

const option = (page: Page, name: string | RegExp) => page.getByRole('radio', { name })
const confirm = (page: Page) => page.getByRole('button', { name: '确定' })
const wear = (page: Page, name: string) => option(page, name).check()
async function choose(page: Page, name: string | RegExp) {
  await option(page, name).check()
  await confirm(page).click()
}
const scene = (page: Page, title: string) => expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(title)
const stored = (page: Page, name = key) => page.evaluate((entry) => localStorage.getItem(entry), name)

async function reachEnding(page: Page) {
  for (const name of ['接下灯芯', '走上防波堤', '贴着内侧慢慢挪', '换上新灯芯']) await choose(page, name)
  await scene(page, '灯亮了')
}

test('plays from the start to the reward and survives a reload at every step', async ({ page }) => {
  await page.goto(`/adventure/?seed=${saved}`)
  await expect(page.getByRole('banner')).toContainText('本地规则样例，不含 AI，不含 UE')
  const step = async (name: string | RegExp, title: string, act = choose) => {
    await act(page, name)
    await scene(page, title)
    const before = await page.getByRole('main').innerText()
    await page.reload()
    await expect(page.getByRole('main')).toHaveText(before, { useInnerText: true })
  }
  await step('接下灯芯', '工具棚')
  await expect(page.locator('#quest')).toContainText('进行中')
  await step('翻找墙边的木箱', '工具棚')
  await expect(option(page, '翻找墙边的木箱')).toHaveCount(0)
  await step('装备防滑靴', '工具棚', (_, name) => wear(page, name as string))
  await expect(option(page, '装备防滑靴')).toBeChecked()
  await step('走上防波堤', '防波堤')
  await step(/趁空当冲过去/, '浪停的一刻')
  const die = d20(saved, 0)
  await expect(page.locator('#roll')).toHaveText(`D20 掷出 ${die} + 装备 3 = ${die + 3}，难度 12。`)
  await expect(page.locator('#bag')).toContainText('海玻璃 × 1')
  await step('爬上航标', '航标顶上')
  await step('换上新灯芯', '灯亮了')
  await expect(page.locator('#bag')).not.toContainText('备用灯芯')
  await step('领取奖励', '灯亮了')
  await expect(page.locator('#bag')).toContainText('守灯人别针 × 1')
  await expect(page.locator('#quest')).toContainText('奖励已领取')
  await expect(option(page, '领取奖励')).toHaveCount(0)
})

test('a failed check takes the other way and still reaches the end', async ({ page }) => {
  await page.goto(`/adventure/?seed=${unlucky}`)
  for (const name of ['接下灯芯', '走上防波堤', /趁空当冲过去/]) await choose(page, name)
  await scene(page, '浑身湿透')
  await expect(page.locator('#roll')).toHaveText(`D20 掷出 ${d20(unlucky, 0)}，难度 12。`)
  await expect(page.locator('#bag')).not.toContainText('海玻璃')
  for (const name of [/爬上航标/, '换上新灯芯', '领取奖励', '再玩一次']) await choose(page, name)
  await page.getByRole('button', { name: '清除并重新开始' }).click()
  await scene(page, '栈桥尽头')
  await expect(page.locator('#bag')).toContainText('还没有物品')
})

/** Real touches on one spot. Nothing is awaited between them except the gap, as with an impatient finger. */
async function tapSpot(page: Page, target: Locator, gap: number, times: number) {
  await target.evaluate((node) => (node.closest('label') ?? node).scrollIntoView({ block: 'center' }))
  const box = (await target.boundingBox())!
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  const before = await page.evaluate(() => (window as unknown as { touches: number }).touches)
  for (let tap = 0; tap < times; tap += 1) {
    if (tap > 0) await page.waitForTimeout(gap)
    await page.touchscreen.tap(x, y)
  }
  // The page saw every one of them as a touch, none as a mouse press.
  expect(await page.evaluate(() => (window as unknown as { touches: number }).touches)).toBe(before + times)
}

for (const [gap, times] of [[100, 2], [250, 2], [400, 2], [700, 2], [100, 5]] as const) {
  test(`${times} touches on one spot ${gap} ms apart never take a second step`, async ({ page, hasTouch }) => {
    test.skip(!hasTouch, 'no touch screen')
    test.setTimeout(60_000)
    await page.addInitScript(() => {
      Object.assign(window, { touches: 0 })
      addEventListener('touchstart', () => { (window as unknown as { touches: number }).touches += 1 }, true)
    })
    await page.goto(`/adventure/?seed=${saved}`)
    const tap = (target: Locator) => tapSpot(page, target, gap, times)
    const save = async () => JSON.parse((await stored(page))!)
    const step = async (name: string | RegExp, title: string) => {
      const { turn } = await save()
      await tap(option(page, name))
      expect((await save()).turn, 'choosing alone does nothing').toBe(turn)
      await tap(confirm(page))
      await scene(page, title)
      await expect(confirm(page)).toBeDisabled()
      const after = await stored(page)
      expect(JSON.parse(after!).turn).toBe(turn + 1)
      await page.reload()
      await scene(page, title)
      expect(await stored(page)).toBe(after)
    }
    await step('接下灯芯', '工具棚')
    await expect(option(page, '翻找墙边的木箱')).toBeVisible()
    await step('翻找墙边的木箱', '工具棚')
    for (const [name, equipped] of [['装备防滑靴', ['boots']], ['卸下防滑靴', []], ['装备防滑靴', ['boots']]] as const) {
      const { turn } = await save()
      await tap(option(page, name))
      expect(await save()).toMatchObject({ turn: turn + 1, equipped })
    }
    await step('走上防波堤', '防波堤')
    await step(/趁空当冲过去/, '浪停的一刻')
    await step('爬上航标', '航标顶上')
    await step('换上新灯芯', '灯亮了')
    await step('领取奖励', '灯亮了')

    const finished = await stored(page)
    expect(JSON.parse(finished!)).toMatchObject({ quest: 'rewarded', equipped: ['boots'] })
    await tap(option(page, '再玩一次'))
    await tap(confirm(page))
    await expect(page.getByRole('dialog')).toBeVisible()
    expect(await stored(page)).toBe(finished)
    await tap(page.getByRole('button', { name: '取消' }))
    await expect(page.getByRole('dialog')).toBeHidden()
    expect(await stored(page)).toBe(finished)
    await page.reload()
    await expect(page.locator('#bag')).toContainText('守灯人别针 × 1')
    expect(await stored(page)).toBe(finished)

    await tap(option(page, '再玩一次'))
    await tap(confirm(page))
    await tap(page.getByRole('button', { name: '清除并重新开始' }))
    await scene(page, '栈桥尽头')
    expect(await save()).toMatchObject({ turn: 0, items: [], quest: 'open' })
  })
}

test('double clicks and an outdated tab cannot pay twice or undo progress', async ({ page, context }) => {
  await page.goto(`/adventure/?seed=${lucky}`)
  const twice = async (on: Page, name: string) => {
    await option(on, name).dblclick()
    await confirm(on).dblclick()
  }
  await twice(page, '接下灯芯')
  await scene(page, '工具棚')
  for (const name of ['走上防波堤', '贴着内侧慢慢挪', '换上新灯芯']) await choose(page, name)

  const other = await context.newPage()
  // The other tab never hears about changes, as if it had been asleep.
  await other.addInitScript(() => addEventListener('storage', (event) => event.stopImmediatePropagation(), true))
  await other.goto('/adventure/')
  await expect(option(other, '领取奖励')).toBeVisible()
  await twice(page, '领取奖励')
  const paid = await stored(page)
  expect(JSON.parse(paid!)).toMatchObject({ quest: 'rewarded', items: [{ item: 'keeper-pin', count: 1 }] })
  await choose(other, '领取奖励')
  await expect(other.locator('#quest')).toContainText('奖励已领取')
  await expect(other.locator('#bag')).toContainText('守灯人别针 × 1')
  expect(await stored(other)).toBe(paid)

  // The sleeping tab may not clear an adventure the player has started since.
  await choose(page, '再玩一次')
  await page.getByRole('button', { name: '清除并重新开始' }).click()
  await choose(page, '接下灯芯')
  const second = await stored(page)
  await choose(other, '再玩一次')
  await other.getByRole('button', { name: '清除并重新开始' }).click()
  await scene(other, '工具棚')
  expect(await stored(other)).toBe(second)
})

test('starting over asks first, and Escape or cancel keeps everything', async ({ page }) => {
  await page.goto('/adventure/')
  await reachEnding(page)
  await choose(page, '领取奖励')
  const finished = await stored(page)
  const dialog = page.getByRole('dialog', { name: '清除进度，重新开始？' })
  await option(page, '再玩一次').focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('button', { name: '取消' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()
  await confirm(page).click()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  expect(await stored(page)).toBe(finished)
  // Even with doubled text the dialog stands clear of the button that opened it, so a repeated tap cannot answer it.
  for (const size of ['100%', '200%']) {
    await page.evaluate((value) => { document.documentElement.style.fontSize = value }, size)
    const bar = (await confirm(page).boundingBox())!
    await confirm(page).click()
    const box = (await dialog.boundingBox())!
    expect(box.y + box.height, size).toBeLessThan(bar.y)
    await dialog.getByRole('button', { name: '取消' }).click()
  }
})

test('an awake tab follows the progress made in another one', async ({ page, context }) => {
  await page.goto('/adventure/')
  const other = await context.newPage()
  await other.goto('/adventure/')
  await choose(page, '接下灯芯')
  await scene(other, '工具棚')
})

/** Leaves with a choice made but not confirmed and comes back, twice, then goes on from what the page shows. */
async function leaveAndComeBack(page: Page, kept: boolean) {
  await page.goto(`/adventure/?seed=${lucky}`)
  await choose(page, '接下灯芯')
  await choose(page, '翻找墙边的木箱')
  await wear(page, '装备防滑靴')
  const before = await stored(page)
  for (let trip = 0; trip < 2; trip += 1) {
    await option(page, '走上防波堤').check()
    await page.evaluate(() => { Object.assign(window, { kept: true }) })
    await page.getByRole('link', { name: '返回工程验证页' }).click()
    await expect(page.getByRole('link', { name: '试玩本地冒险样例' })).toBeVisible()
    // page.goBack() waits for a load event, which a kept page never fires again.
    await page.evaluate(() => { setTimeout(() => history.back()) })
    await scene(page, '工具棚')
    expect(await page.evaluate(() => 'kept' in window), 'the browser kept the page').toBe(kept)
    expect(await stored(page)).toBe(before)
    await expect(option(page, '装备防滑靴')).toBeChecked()
    expect(await confirm(page).isEnabled(), 'a marked choice can be confirmed').toBe(await option(page, '走上防波堤').isChecked())
  }
  await option(page, '走上防波堤').dblclick()
  await confirm(page).dblclick()
  await scene(page, '防波堤')
  const after = await stored(page)
  expect(JSON.parse(after!)).toMatchObject({ turn: JSON.parse(before!).turn + 1, equipped: ['boots'] })
  await page.reload()
  await scene(page, '防波堤')
  await expect(confirm(page)).toBeDisabled()
  expect(await stored(page)).toBe(after)
}

test('coming back to a page the browser has dropped leaves every choice usable', ({ page }) => leaveAndComeBack(page, false))

test('coming back to a page the browser has kept leaves every choice usable', async ({ browserName, playwright, channel, proxy, baseURL, viewport, isMobile, hasTouch }) => {
  test.skip(browserName !== 'chromium', 'only Chrome lets a test switch its page cache on')
  // Playwright turns this cache off, players have it on. This browser lies outside the guard, the closed proxy still blocks outside requests.
  const browser = await playwright.chromium.launch({ channel, proxy, ignoreDefaultArgs: ['--disable-back-forward-cache'] })
  try {
    await leaveAndComeBack(await browser.newPage({ baseURL, viewport, isMobile, hasTouch }), true)
  } finally {
    await browser.close()
  }
})

test('a tab never writes because another tab removed or replaced the save', async ({ page, context }) => {
  await page.goto('/adventure/')
  await choose(page, '接下灯芯')
  const other = await context.newPage()
  await other.goto('/version.json')
  await other.evaluate((entry) => localStorage.removeItem(entry), key)
  const newer = '{"format":1,"adventure":"starter","revision":2}'
  await other.evaluate(() => new Promise((resolve) => setTimeout(resolve, 300)))
  expect(await stored(other), 'removed and left alone').toBeNull()
  await other.evaluate(([entry, value]) => localStorage.setItem(entry, value), [key, newer] as const)
  await scene(page, '无法读取存档')
  expect(await stored(other)).toBe(newer)
})

test('of two tabs that offer a fresh start only the first one takes it', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(([entry, value]) => localStorage.setItem(entry, value), [key, 'broken'] as const)
  await page.goto('/adventure/')
  const other = await context.newPage()
  // The other tab never hears about changes, as if it had been asleep.
  await other.addInitScript(() => addEventListener('storage', (event) => event.stopImmediatePropagation(), true))
  await other.goto('/adventure/')
  await page.getByRole('button', { name: '备份原存档，重新开始' }).click()
  await choose(page, '接下灯芯')
  const played = await stored(page)
  await other.getByRole('button', { name: '备份原存档，重新开始' }).click()
  await scene(other, '工具棚')
  expect(await stored(other)).toBe(played)
  expect(await stored(other, `${key}:backup:1`)).toBe('broken')
  expect(await stored(other, `${key}:backup:2`)).toBeNull()
})

for (const [name, text, message] of [
  ['damaged', '{"format":1,"adventure":"starter"', '这份存档已损坏'],
  ['newer', '{"format":2,"adventure":"starter","revision":1}', '这份存档来自其他版本'],
] as const) {
  test(`a ${name} save is kept until the player decides, then backed up`, async ({ page }) => {
    await page.goto('/')
    await page.evaluate(([entry, value]) => localStorage.setItem(entry, value), [key, text] as const)
    await page.goto('/adventure/')
    await scene(page, '无法读取存档')
    await expect(page.getByRole('main')).toContainText(message)
    await page.reload()
    expect(await stored(page)).toBe(text)
    await page.getByRole('button', { name: '备份原存档，重新开始' }).dblclick()
    await scene(page, '栈桥尽头')
    expect(await stored(page, `${key}:backup:1`)).toBe(text)
  })
}

const refuseWrites = () => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') } }

test('a full storage keeps the damaged save and says so', async ({ page }) => {
  await page.goto('/')
  await page.evaluate((entry) => localStorage.setItem(entry, 'broken'), key)
  await page.addInitScript(refuseWrites)
  await page.goto('/adventure/')
  await page.getByRole('button', { name: '备份原存档，重新开始' }).click()
  await expect(page.getByRole('status')).toContainText('备份失败，原存档仍在')
  expect(await stored(page)).toBe('broken')
})

/** Lets a test fill the storage of one page and free it again, while other pages go on writing. */
const fillable = () => {
  const write = Storage.prototype.setItem
  Storage.prototype.setItem = function (name, value) {
    if ((window as unknown as { full?: boolean }).full) throw new DOMException('full', 'QuotaExceededError')
    write.call(this, name, value)
  }
}
const fill = (page: Page, full: boolean) => page.evaluate((value) => { Object.assign(window, { full: value }) }, full)
const notice = (page: Page) => page.locator('#saved')

test('progress that could not be stored is stored with the next step when nothing else was', async ({ page }) => {
  await page.addInitScript(fillable)
  await page.goto('/adventure/')
  await choose(page, '接下灯芯')
  const before = await stored(page)
  await fill(page, true)
  await choose(page, '翻找墙边的木箱')
  await expect(notice(page)).toContainText('无法写入浏览器存储')
  await expect(notice(page)).toBeInViewport()
  expect(await stored(page)).toBe(before)
  await fill(page, false)
  await choose(page, '走上防波堤')
  await expect(notice(page)).toContainText('进度已保存')
  await page.reload()
  await scene(page, '防波堤')
  await expect(page.locator('#bag')).toContainText('防滑靴 × 1')
})

test('progress that could not be stored never replaces a later save of another tab', async ({ page, context }) => {
  await page.addInitScript(fillable)
  await page.goto('/adventure/')
  for (const name of ['接下灯芯', '走上防波堤', '贴着内侧慢慢挪']) await choose(page, name)
  const other = await context.newPage()
  await other.goto('/adventure/')
  await fill(page, true)
  await choose(page, '换上新灯芯')
  await expect(notice(page)).toContainText('无法写入浏览器存储')

  for (const name of ['换上新灯芯', '领取奖励', '再玩一次']) await choose(other, name)
  await other.getByRole('button', { name: '清除并重新开始' }).click()
  await choose(other, '接下灯芯')
  const newer = await stored(other)

  await fill(page, false)
  const untouched = async () => {
    await expect(notice(page)).toContainText('本页没有覆盖它')
    await expect(notice(page)).toBeInViewport()
    expect(await stored(page)).toBe(newer)
  }
  await choose(page, '领取奖励')
  await expect(page.locator('#bag')).toContainText('守灯人别针 × 1')
  await untouched()
  await choose(page, '再玩一次')
  await page.getByRole('button', { name: '清除并重新开始' }).click()
  await scene(page, '栈桥尽头')
  await untouched()

  await scene(other, '工具棚')
  await page.reload()
  await scene(page, '工具棚')
  expect(await stored(page)).toBe(newer)
  await choose(page, '走上防波堤')
  await expect(notice(page)).toContainText('进度已保存')
  await scene(other, '防波堤')
})

test('progress that could not be stored does not bring back a save that was removed', async ({ page, context }) => {
  await page.addInitScript(fillable)
  await page.goto('/adventure/')
  await choose(page, '接下灯芯')
  await fill(page, true)
  await choose(page, '翻找墙边的木箱')
  const other = await context.newPage()
  await other.goto('/version.json')
  await other.evaluate((entry) => localStorage.removeItem(entry), key)
  await fill(page, false)
  await choose(page, '走上防波堤')
  await scene(page, '防波堤')
  await expect(notice(page)).toContainText('本页没有覆盖它')
  expect(await stored(other)).toBeNull()
})

test('a page that never had storage leaves the save of another tab alone', async ({ page, context }) => {
  await page.addInitScript(fillable)
  await page.addInitScript(() => { Object.assign(window, { full: true }) })
  await page.goto('/adventure/')
  await expect(notice(page)).toContainText('无法写入浏览器存储')
  const denied = await context.newPage()
  await denied.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError') } }))
  await denied.goto('/adventure/')
  const other = await context.newPage()
  await other.goto('/adventure/')
  await choose(other, '接下灯芯')
  const newer = await stored(other)
  await fill(page, false)
  for (const [on, text] of [[page, '本页没有覆盖它'], [denied, '无法写入浏览器存储']] as const) {
    await choose(on, '接下灯芯')
    await choose(on, '翻找墙边的木箱')
    await expect(notice(on)).toContainText(text)
    await expect(on.locator('#bag')).toContainText('防滑靴 × 1')
    expect(await stored(other)).toBe(newer)
  }
  await scene(other, '工具棚')
})

test('without storage the adventure can be finished and warns about it', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError') } }))
  await page.goto('/adventure/')
  await expect(page.locator('#saved')).toContainText('刷新后会丢失')
  await reachEnding(page)
  await choose(page, '领取奖励')
  await expect(page.locator('#bag')).toContainText('守灯人别针 × 1')
})

test('fits the screen, also with doubled text, and works from the keyboard', async ({ page, browserName }) => {
  await page.goto('/adventure/')
  for (const target of [page.locator('label', { hasText: '接下灯芯' }), confirm(page)]) await expect(target).toBeInViewport({ ratio: 1 })
  await page.keyboard.press(browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab')
  await expect(option(page, '接下灯芯')).toBeFocused()
  await page.keyboard.press('Space')
  await page.keyboard.press('Enter')
  await scene(page, '工具棚')
  await expect(page.getByRole('heading', { name: '工具棚' })).toBeFocused()
  await choose(page, '翻找墙边的木箱')
  await wear(page, '装备防滑靴')
  await expect(option(page, '装备防滑靴')).toBeFocused()
  for (const button of await page.locator('button:visible, label').all()) {
    const box = (await button.boundingBox())!
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
  }
  for (const size of ['100%', '200%']) {
    const { content, view } = await page.evaluate((value) => {
      document.documentElement.style.fontSize = value
      return { content: document.documentElement.scrollWidth, view: document.documentElement.clientWidth }
    }, size)
    expect(content, size).toBeLessThanOrEqual(view)
  }
})
