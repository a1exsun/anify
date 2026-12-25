// Rehearses upgrade and rollback on this machine: real builds of three commits, served by the Workers runtime of the
// pinned wrangler without an account, and played in real browsers. It says nothing about the cloud.
import assert from 'node:assert/strict'
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, devices, expect, webkit, type Browser, type BrowserContextOptions, type Page } from '@playwright/test'
import { inspectTarget, smoke } from './release.ts'
import { buildSource, cleanEnvironment, cloneHead, wrangler } from './source.ts'

type Release = { name: string; commit: string; folder: string; asset: string }

const port = Number(process.env.ANIFY_DRILL_PORT ?? 4395)
const origin = `http://127.0.0.1:${port}`
const folder = mkdtempSync(join(tmpdir(), 'anify-drill-'))
const source = join(folder, 'source')
const key = 'anify-open:starter'
const rounds = 5 // the write of an old tab is a race, so one try proves little

const env = cleanEnvironment(join(folder, 'home'))

const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=drill', '-c', 'user.email=drill@localhost', ...args], { cwd: source, encoding: 'utf8' }).trim()

/** Commits the given edits to JSON files on top of the previous release and builds the result. */
function release(name: string, edits: Record<string, object> = {}): Release {
  for (const [path, edit] of Object.entries(edits)) {
    const file = join(source, path)
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), ...edit }))
  }
  if (Object.keys(edits).length > 0) git('commit', '--quiet', '--all', '--message', `chore: Make release ${name} for the rollback rehearsal on this machine only and never publish it anywhere`)
  buildSource(folder)
  const target = join(folder, name)
  for (const path of ['samples/verification-page/dist', 'deploy/preview']) cpSync(join(source, path), join(target, path), { recursive: true })
  const asset = readFileSync(join(target, 'samples/verification-page/dist/index.html'), 'utf8').match(/\/assets\/[^"]+\.js/)![0]
  return { name, commit: git('rev-parse', 'HEAD'), folder: target, asset }
}

let server: { child: ChildProcess; closed: Promise<unknown> } | undefined

async function stop() {
  server?.child.kill()
  await server?.closed
  server = undefined
}

/** Replaces the running release, as a deployment or a rollback does, on the same address and so with the same saves. */
async function serve({ name, commit, folder }: Release) {
  await stop()
  let log = ''
  const child = spawn(process.execPath, [wrangler, 'dev', '--config', join(folder, 'deploy/preview/wrangler.json'),
    '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', '0'], { cwd: folder, env })
  server = { child, closed: new Promise((resolve) => child.once('close', resolve)) }
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { log += chunk })
  for (const end = Date.now() + 20_000; !log.includes(`Ready on ${origin}`); await new Promise((resolve) => setTimeout(resolve, 50))) {
    if (child.exitCode !== null || Date.now() > end) throw new Error(`Release ${name} did not start:\n${log}`)
  }
  assert.deepEqual(await smoke(origin, commit), [], `smoke of release ${name}`)
}

const stored = (page: Page, name = key) => page.evaluate((entry) => localStorage.getItem(entry), name)
const scene = (page: Page, title: string) => expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(title)
async function choose(page: Page, name: string) {
  await page.getByRole('radio', { name }).check()
  await page.getByRole('button', { name: '确定' }).click()
}

/** A tab left open over the switch notices it, and an ordinary visit gets the new release without a forced reload. */
async function visitHome(page: Page, { commit }: Release, other: Release, first: boolean) {
  const status = page.getByRole('status')
  if (!first) {
    await page.getByRole('button', { name: '重新核对' }).click()
    await expect(status).toContainText('版本不一致')
  }
  await page.goto(origin)
  await expect(status).toContainText('版本一致')
  await expect(page.locator('#commit')).toHaveText(commit.slice(0, 12))
  // A tab from the other release may ask for a file this one lacks. The answer must not outlive the next switch.
  assert.equal(await page.evaluate(async (path) => (await fetch(path)).status, other.asset), 404)
  // Where the former preview had its sign-in, a visitor who never saw it stays on the page for missing addresses.
  assert.equal((await page.goto(`${origin}/login?next=/adventure/`))!.status(), 404)
  await page.waitForLoadState('networkidle')
  assert.equal(page.url(), `${origin}/login?next=/adventure/`)
  await page.getByRole('link', { name: '回到首页' }).click()
  await expect(status).toContainText('版本一致')
}

/** The same adventure in both releases: one save is played on through every switch. */
async function playOn(page: Page, stage: number, save: string | null): Promise<string> {
  await page.goto(`${origin}/adventure/`)
  if (stage > 0) assert.equal(await stored(page), save, 'the save survived the switch unchanged')
  const steps = [['接下灯芯'], ['翻找墙边的木箱'], ['走上防波堤', '贴着内侧慢慢挪'], ['换上新灯芯', '领取奖励']][stage]!
  await scene(page, ['栈桥尽头', '工具棚', '工具棚', '航标顶上'][stage]!)
  for (const name of steps) await choose(page, name)
  await scene(page, ['工具棚', '工具棚', '航标顶上', '灯亮了'][stage]!)
  const next = (await stored(page))!
  if (stage === 3) assert.deepEqual(JSON.parse(next).items, [{ item: 'boots', count: 1 }, { item: 'keeper-pin', count: 1 }])
  return next
}

/** The newer release changed the adventure: each refuses the other's save, keeps it as it is, and resumes its own. */
async function startOver(page: Page, stage: number, save: string | null): Promise<string> {
  await page.goto(`${origin}/adventure/`)
  if (stage === 0) {
    await choose(page, '接下灯芯')
  } else if (stage === 1) {
    await scene(page, '无法读取存档')
    await expect(page.getByRole('main')).toContainText('这份存档来自其他版本')
    assert.equal(await stored(page), save, 'the older save was refused but kept')
    await page.getByRole('button', { name: '备份原存档，重新开始' }).click()
    await choose(page, '接下灯芯')
    assert.equal(await stored(page, `${key}:backup:1`), save, 'the older save was backed up')
  } else if (stage === 2) {
    await scene(page, '无法读取存档')
    assert.equal(await stored(page), save, 'the newer save was refused but kept after the rollback')
  } else {
    assert.equal(await stored(page), save, 'the newer save is still there')
    await scene(page, '工具棚')
  }
  return (await stored(page))!
}

/** As startOver, but the page of the older release stays open all along and must not write a word of its own. */
async function twoTabs(old: Page, stage: number, save: string | null): Promise<string> {
  if (stage === 0) return startOver(old, stage, save)
  const page = await old.context().newPage()
  const step = async (name: string, title: string) => {
    await choose(page, name)
    await scene(page, title)
    const next = await stored(page)
    // The old tab has heard of the change, shows that it cannot read it, and leaves it alone.
    await scene(old, '无法读取存档')
    assert.equal(await stored(old), next, 'the old tab left the newer save alone')
    return next!
  }
  await page.goto(`${origin}/adventure/`)
  if (stage === 1) {
    await scene(page, '无法读取存档')
    await page.getByRole('button', { name: '备份原存档，重新开始' }).dblclick()
    await scene(page, '栈桥尽头')
    const next = await step('接下灯芯', '工具棚')
    const backups = await page.evaluate((prefix) => Object.keys(localStorage).filter((name) => name.startsWith(prefix)), `${key}:backup:`)
    assert.deepEqual(backups, [`${key}:backup:1`], 'exactly one backup')
    assert.equal(await stored(page, `${key}:backup:1`), save, 'the older save was backed up as it was')
    await page.close()
    return next
  }
  assert.equal(await stored(page), save, 'the switch left the newer save alone')
  if (stage === 2) await scene(page, '无法读取存档')
  else {
    save = await step('翻找墙边的木箱', '工具棚')
    assert.equal(await stored(page, `${key}:backup:2`), null, 'still one backup')
  }
  await page.close()
  return save!
}

/** As above, but the player touches nothing in the newer release and so goes on after the rollback. */
async function onlyLook(page: Page, stage: number, save: string | null): Promise<string> {
  await page.goto(`${origin}/adventure/`)
  if (stage === 0) await choose(page, '接下灯芯')
  else assert.equal(await stored(page), save, 'looking changed nothing')
  await scene(page, stage % 2 === 0 ? '工具棚' : '无法读取存档')
  return (await stored(page))!
}

type Journey = typeof playOn
type Phone = { browser: Browser; options: BrowserContextOptions }

async function rehearse(phones: Phone[], order: Release[], journeys: Journey[]) {
  const players = await Promise.all(phones.flatMap(({ browser, options }) => journeys.map(async (journey) => {
    const context = await browser.newContext(options)
    context.setDefaultTimeout(10_000)
    const errors: string[] = []
    context.on('weberror', (error) => errors.push(String(error.error())))
    return { journey, errors, context, home: await context.newPage(), game: await context.newPage(), save: null as string | null }
  })))
  for (const [stage, current] of order.entries()) {
    await serve(current)
    await Promise.all(players.map(async (player) => {
      await visitHome(player.home, current, order[(stage + 1) % order.length]!, stage === 0)
      player.save = await player.journey(player.game, stage, player.save)
      assert.deepEqual(player.errors, [], 'page errors')
    }))
    console.log(`${stage + 1}. ${current.name} ${current.commit.slice(0, 12)}: smoke, open tab, reload and ${[...new Set(journeys.map(({ name }) => name))].join(', ')} passed.`)
  }
  await Promise.all(players.map(({ context }) => context.close()))
}

const browsers: Browser[] = []
try {
  cloneHead(folder)
  const config = JSON.parse(readFileSync(join(source, 'deploy/preview/wrangler.json'), 'utf8'))
  assert.deepEqual(inspectTarget(config), [])
  const { version } = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8')) as { version: string }
  const { revision } = JSON.parse(readFileSync(join(source, 'samples/starter/adventure.json'), 'utf8')) as { revision: number }
  const newer = version.replace(/\d+$/, (patch) => String(Number(patch) + 1))
  const a = release('A')
  const b = release('B', { 'package.json': { version: newer } })
  const c = release('C', { 'samples/starter/adventure.json': { revision: revision + 1 } })

  // The real tool accepts the target and lists what it would upload, without an account.
  const plan = execFileSync(process.execPath, [wrangler, 'deploy', '--dry-run', '--config', join(a.folder, 'deploy/preview/wrangler.json')], { cwd: a.folder, env, encoding: 'utf8' })
  assert.match(plan, /No bindings found\.\s+--dry-run: exiting now\./)

  const proxy = { server: 'http://127.0.0.1:9', bypass: '127.0.0.1' } // anything else goes to a closed port
  browsers.push(...await Promise.all([webkit.launch({ proxy }), chromium.launch({ channel: 'chrome', proxy })]))
  const phones = [
    { browser: browsers[0]!, options: { ...devices['iPhone 15'], viewport: { width: 390, height: 844 } } },
    { browser: browsers[1]!, options: devices['Pixel 7']! },
  ]
  console.log('Same adventure in both releases:')
  await rehearse(phones, [a, b, a, b], [playOn])
  console.log('Newer release changes the adventure:')
  await rehearse(phones, [a, c, a, c], [startOver, onlyLook, ...Array<Journey>(rounds).fill(twoTabs)])
  console.log('Local rehearsal passed on the Workers runtime of this machine. No cloud was involved.')
} finally {
  await Promise.all(browsers.map((browser) => browser.close()))
  await stop()
  rmSync(folder, { recursive: true, force: true })
}
