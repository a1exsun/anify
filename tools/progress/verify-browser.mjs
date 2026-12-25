#!/usr/bin/env node
// 以 file:// 打开看板做离线检查。默认不写文件，截图只存到 --screenshots 指定的目录。Playwright 不是本目录的依赖，由 PLAYWRIGHT_MODULE 或仓库已有安装提供。
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import './model.js';
import './progress.data.js';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { page: { type: 'string' }, screenshots: { type: 'string' } } });
const { summarize, allTasks, previewed, STATUS } = globalThis.ProgressModel;
const playwright = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : '@playwright/test');
const { chromium, webkit } = playwright.default ?? playwright;
const here = fileURLToPath(new URL('.', import.meta.url));
const pageUrl = pathToFileURL(values.page ? resolve(values.page) : join(here, 'index.html')).href;
const shots = values.screenshots ? resolve(values.screenshots) : null;
if (shots) mkdirSync(shots, { recursive: true });
const data = globalThis.ANIFY_PROGRESS;
const total = summarize(allTasks(data));

const VIEWS = [
  { name: 'mobile', width: 390, height: 844, mobile: true },
  { name: 'mobile-small', width: 320, height: 568, mobile: true },
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'desktop-dark', width: 1440, height: 900, colorScheme: 'dark' },
  { name: 'mobile-dark', width: 390, height: 844, mobile: true, colorScheme: 'dark' },
];
const SAVED = ['mobile', 'desktop', 'mobile-dark'];

async function open(browser, url, view) {
  const context = await browser.newContext({
    viewport: { width: view.width, height: view.height }, deviceScaleFactor: view.mobile ? 2 : 1,
    isMobile: !!view.mobile, hasTouch: !!view.mobile, colorScheme: view.colorScheme ?? 'light',
    locale: 'zh-CN', timezoneId: 'UTC', offline: true,
  });
  const page = await context.newPage();
  const problems = [];
  // 单文件快照除自身外不应再读任何文件。
  page.on('request', (r) => (values.page ? r.url() === url : r.url().startsWith('file:')) || problems.push(`多余请求 ${r.url()}`));
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  await page.goto(url);
  return { context, page, problems };
}

async function layout(page, where) {
  const issues = await page.evaluate(() => {
    const out = [];
    if (document.documentElement.scrollWidth > innerWidth) out.push('横向滚动');
    for (const node of document.querySelectorAll('button, summary')) {
      const box = node.getBoundingClientRect();
      if (box.width && (box.height < 44 || box.width < 44)) out.push(`触点过小 ${node.textContent}`);
    }
    return out;
  });
  assert.deepEqual(issues, [], where);
}

async function check(browser, engine, view) {
  const where = `${engine} ${view.name}`;
  const { context, page, problems } = await open(browser, pageUrl, view);
  assert.equal(await page.locator('#total').textContent(), total.total ? `${total.percent}%` : '—', where);
  const tested = previewed(data).map((m) => m.code).join('、') || '尚无';
  assert.equal(await page.locator('.preview h2').textContent(), `Preview 已实测的里程碑：${tested}`, where);
  assert.equal(await page.locator('.route button').count(), data.milestones.length, where);
  assert.equal(await page.locator('.tasks li:visible').count(), total.total, where);
  await layout(page, where);
  if (shots && engine === 'chromium' && SAVED.includes(view.name)) await page.screenshot({ path: join(shots, `${view.name}.png`), fullPage: !view.mobile ? false : view.name === 'mobile' });

  for (const [key, label] of Object.entries(STATUS)) {
    await page.locator('.filters button', { hasText: label }).click();
    assert.equal(await page.locator('.tasks li:visible').count(), total.counts[key], `${where} ${label}`);
    assert.equal(await page.locator('.empty:visible').count(), total.counts[key] ? 0 : 1, `${where} ${label}`);
  }
  await page.locator('.reset').click();
  assert.equal(await page.locator('.tasks li:visible').count(), total.total, where);

  // 优先看未验收里程碑中带证据的任务，截图能同时展示进展和证据。
  const index = Math.max(data.milestones.findIndex((m) => m.tasks.some((t) => t.status !== 'accepted' && t.evidence.length)), data.milestones.findIndex((m) => m.tasks.length));
  if (index >= 0) {
    const m = data.milestones[index];
    const task = m.tasks.find((t) => t.evidence.length) ?? m.tasks[0];
    await page.locator('.route button').nth(index).click();
    assert.equal(await page.locator('.tasks li:visible').count(), m.tasks.length, where);
    const summary = page.locator('summary', { hasText: task.title });
    await summary.focus();
    await page.keyboard.press('Enter');
    const detail = page.locator('details[open]');
    for (const text of [task.progress, ...task.evidence.map((e) => e.text)]) await detail.getByText(text).waitFor({ state: 'visible' });
    await layout(page, `${where} 详情`);
    if (shots && engine === 'chromium' && view.name === 'mobile') await page.screenshot({ path: join(shots, 'mobile-detail.png') });
  }
  assert.deepEqual(problems, [], where);
  await context.close();
}

async function edgeCases(browser, engine) {
  const dir = mkdtempSync(join(tmpdir(), 'progress-page-'));
  try {
    for (const name of ['index.html', 'model.js']) cpSync(join(here, name), join(dir, name));
    const url = pathToFileURL(join(dir, 'index.html')).href;
    const load = async (source, assertion) => {
      writeFileSync(join(dir, 'progress.data.js'), source);
      const { context, page, problems } = await open(browser, url, VIEWS[0]);
      await assertion(page, problems);
      await context.close();
    };
    const source = (value) => `globalThis.ANIFY_PROGRESS = ${JSON.stringify(value)};`;
    const variant = (edit) => { const copy = structuredClone(data); edit(copy); return source(copy); };

    await load(variant((d) => { for (const m of d.milestones) m.tasks = []; }), async (page) => {
      assert.equal(await page.locator('#total').textContent(), '—', `${engine} 零任务`);
      assert.equal(await page.locator('.route .none').count(), data.milestones.length);
      assert.doesNotMatch(await page.locator('main').innerText(), /NaN|null|\d%/);
    });
    const markup = '<img src=x onerror=alert(1)>';
    await load(variant((d) => {
      const [m] = d.milestones;
      Object.assign(m, { title: markup, goal: markup, preview: { text: markup, at: m.tasks[0].updatedAt } });
      Object.assign(m.tasks[0], { title: markup, status: 'blocked', blocker: markup, progress: markup, evidence: [{ kind: 'mock', text: markup, at: m.tasks[0].updatedAt }] });
    }), async (page, problems) => {
      assert.equal(await page.locator('main img').count(), 0, `${engine} 文字不得变成标签`);
      const task = page.locator('.tasks li').first();
      assert.equal((await task.textContent()).split(markup).length - 1, 4, `${engine} 标题、阻塞、进展和证据原样显示`);
      assert.equal((await page.locator('.group header').first().textContent()).split(markup).length - 1, 3, `${engine} 里程碑文字原样显示`);
      assert.equal(await page.locator('.cells i').first().getAttribute('title'), `${markup}：${STATUS.blocked}`);
      assert.equal(await page.locator('main [onerror], main [onclick]').count(), 0);
      assert.doesNotMatch(await page.locator('main').textContent(), /null|undefined|\[object/);
      assert.deepEqual(problems, []);
    });
    await load(variant((d) => { d.milestones[0].tasks[0].evidence = []; }), async (page) => {
      assert.match(await page.getByRole('alert').innerText(), /必须附证据/, `${engine} 错误数据`);
      assert.equal(await page.locator('#total').count(), 0);
    });
    await load(variant((d) => Object.assign(d.milestones[0].tasks[0], { status: 'blocked', blocker: '等待测试设备' })), async (page) => {
      await page.locator('.filters button', { hasText: STATUS.blocked }).click();
      await page.locator('summary:visible').first().click();
      await page.getByText('等待测试设备').waitFor({ state: 'visible' });
    });
    await load('globalThis.ANIFY_PROGRESS = {', async (page) => {
      assert.match(await page.getByRole('alert').innerText(), /没有读到/, `${engine} 数据语法错误`);
    });
  } finally {
    rmSync(dir, { recursive: true });
  }
}

const engines = { chromium, webkit };
const chosen = positionals.length ? positionals : Object.keys(engines);
for (const name of chosen) if (!Object.hasOwn(engines, name)) throw new Error(`未知浏览器 ${name}，可选 chromium、webkit`);
await Promise.all(chosen.map(async (engine) => {
  const browser = await engines[engine].launch(engine === 'chromium' ? { channel: 'chrome' } : {});
  try {
    await Promise.all([...VIEWS.map((view) => check(browser, engine, view)), values.page ? null : edgeCases(browser, engine)]);
    console.log(`${engine} ${browser.version()}：${VIEWS.length} 种视图${values.page ? '' : '和 5 种特殊数据'}通过`);
  } finally {
    await browser.close();
  }
}));
