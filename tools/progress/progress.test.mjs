import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import './model.js';
import './progress.data.js';

const { STATUS, EVIDENCE, validate, summarize, allTasks, previewed, updatedAt } = globalThis.ProgressModel;
const here = fileURLToPath(new URL('.', import.meta.url));
const AT = '2026-01-02T03:04:05Z';
const task = (over = {}) => ({ id: 'a', title: '任务', status: 'planned', progress: '尚未开始。', blocker: '', evidence: [], updatedAt: AT, ...over });
const board = (...tasks) => ({ title: '看板', milestones: [{ id: 'm0', code: 'M0', title: '阶段', goal: '目标', gate: '门槛', preview: null, tasks }] });
const proof = { kind: 'mock', text: '测试通过', at: AT };
const rejects = (data, pattern) => assert.match(validate(data).join('\n'), pattern);

test('仓库中的数据合法', () => assert.deepEqual(validate(globalThis.ANIFY_PROGRESS), []));

test('原版界面迁移没有全部验收前，首个预览不能算通过', () => {
  const [ui, m2] = ['ui', 'm2'].map((id) => globalThis.ANIFY_PROGRESS.milestones.find((m) => m.id === id));
  if (ui.tasks.every((t) => t.status === 'accepted')) return;
  assert.equal(m2.preview, null);
  assert.notEqual(m2.tasks.find((t) => t.id === 'm2-deploy').status, 'accepted');
});

test('说明文档与代码、数据一致', () => {
  const readme = readFileSync(join(here, 'README.md'), 'utf8');
  for (const key of [...Object.keys(STATUS), ...Object.keys(EVIDENCE)]) assert.ok(readme.includes(`\`${key}\``), key);
  const ids = [...readme.matchAll(/cli\.mjs (?:set|preview) ([\w-]+)/g)].map((m) => m[1]);
  const known = globalThis.ANIFY_PROGRESS.milestones.flatMap((m) => [m.id, ...m.tasks.map((t) => t.id)]);
  assert.ok(ids.length);
  for (const id of ids) assert.ok(known.includes(id), id);
});

test('只有已验收计入百分比，且向下取整', () => {
  const list = [task({ status: 'accepted' }), task({ status: 'review' }), task({ status: 'doing' })];
  assert.deepEqual([summarize(list).accepted, summarize(list).total, summarize(list).percent], [1, 3, 33]);
  const almost = Array.from({ length: 300 }, (_, i) => task({ status: i ? 'accepted' : 'doing' }));
  assert.equal(summarize(almost).percent, 99);
  assert.equal(summarize(almost.slice(1)).percent, 100);
});

test('零任务没有百分比', () => {
  assert.equal(summarize([]).percent, null);
  assert.deepEqual(validate(board()), []);
  assert.equal(updatedAt(board()), null);
  assert.deepEqual(validate({ title: '看板', milestones: [] }), []);
});

test('更新时间取最新任务', () => assert.equal(updatedAt(board(task(), task({ id: 'b', updatedAt: '2026-02-01T00:00:00Z' }))), '2026-02-01T00:00:00Z'));

test('状态与证据、阻塞必须一致', () => {
  assert.deepEqual(validate(board(task({ status: 'accepted', evidence: [proof] }))), []);
  rejects(board(task({ status: 'accepted' })), /必须附证据/);
  rejects(board(task({ status: 'review' })), /必须附证据/);
  rejects(board(task({ status: 'blocked' })), /写明阻塞原因/);
  rejects(board(task({ blocker: '等待' })), /只有受阻任务/);
  rejects(board(task({ status: 'toString' })), /未知状态/);
  rejects(board(task({ evidence: [{ ...proof, kind: 'x' }] })), /未知类型/);
});

test('拒绝结构错误', () => {
  rejects(null, /缺少 milestones/);
  rejects(board(task(), task()), /重复/);
  rejects(board(task({ percent: 50 })), /未知字段 percent/);
  rejects(board(task({ updatedAt: '2026-02-30T00:00:00Z' })), /UTC 时间/);
  rejects(board(task({ updatedAt: '2999-01-01T00:00:00Z' })), /晚于当前时间/);
  rejects(board(null), /必须是对象/);
});

test('拒绝不可公开的内容', () => {
  // 分开拼接，免得仓库自己的公开内容检查把这些假数据当成泄露。
  for (const text of ['见 https://example.com', `联系 ${['a', 'example.com'].join('@')}`, `位于 ${['', 'Users', 'someone'].join('/')}`, '位于 ~/x', '位于 C:\\x', '来自 task_0123456789ab', '事项 12', '修复 #12', '密钥 sk-abcdefghijklmnop', '提交 1a2b3c4', '提交 abcdef1', '发放单 Worker 令牌', '打开 workers.dev']) {
    rejects(board(task({ progress: text })), /不可公开/);
    rejects(board(task({ evidence: [{ ...proof, text }] })), /不可公开/);
  }
  assert.deepEqual(validate(board(task({ progress: 'CI/CD 与 A/B 验证，见 tools/progress/README.md。共 1234567 次，实测 26.74 帧，使用合成账号' }))), []);
});

test('Preview 实测单独记录，不影响任务比例', () => {
  const data = board(task());
  assert.deepEqual(previewed(data), []);
  data.milestones[0].preview = { text: '主流程通过', at: '2026-03-01T00:00:00Z' };
  assert.deepEqual(validate(data), []);
  assert.equal(previewed(data).length, 1);
  assert.equal(summarize(allTasks(data)).percent, 0);
  assert.equal(updatedAt(data), '2026-03-01T00:00:00Z');
  data.milestones[0].preview = { text: '', at: AT };
  rejects(data, /不能为空/);
  delete data.milestones[0].preview;
  rejects(data, /没有实测请写 null/);
});

test('命令行更新、校验，出错时不写文件', () => {
  const dir = mkdtempSync(join(tmpdir(), 'progress-'));
  try {
    const file = join(dir, 'data.js');
    copyFileSync(join(here, 'progress.data.js'), file);
    const run = (...args) => spawnSync(process.execPath, [join(here, 'cli.mjs'), ...args, '--file', file], { encoding: 'utf8' });
    const read = () => JSON.parse(readFileSync(file, 'utf8').replace(/^.*? = /, '').replace(/;\s*$/, ''));
    const find = (id) => allTasks(read()).find((t) => t.id === id);

    assert.equal(run('check').status, 0);
    assert.equal(run('set', 'm7-signoff', '--status', 'blocked', '--blocker', '等待设备').status, 0);
    assert.equal(find('m7-signoff').blocker, '等待设备');

    const before = readFileSync(file, 'utf8');
    for (const args of [['m7-pipeline', '--status', 'accepted'], ['m7-pipeline', '--status', 'x'], ['missing', '--status', 'doing'], ['m7-pipeline'], ['m7-pipeline', '--evidence', '无类型'], ['m7-pipeline', '--progress', 'https://example.com']]) {
      assert.equal(run('set', ...args).status, 1, args.join(' '));
    }
    assert.equal(readFileSync(file, 'utf8'), before);

    const accepted = summarize(allTasks(read())).accepted;
    assert.equal(run('set', 'm7-signoff', '--status', 'accepted', '--evidence', 'cloud-real:流程通过').status, 0);
    assert.equal(find('m7-signoff').blocker, '');
    assert.equal(summarize(allTasks(read())).accepted, accepted + 1);

    assert.equal(run('preview', 'm2', '主流程通过').status, 0);
    assert.equal(previewed(read())[0].preview.text, '主流程通过');
    assert.equal(run('preview', 'm2', '').status, 0);
    assert.equal(previewed(read()).length, 0);
    assert.equal(run('preview', 'missing', 'x').status, 1);
    assert.equal(run('preview', 'm2').status, 1);

    assert.equal(run('set', 'm7-parity', '--progress', '</script><script>$& 结束').status, 0);
    const page = join(dir, 'snapshot.html');
    assert.equal(run('snapshot', page).status, 0);
    const html = readFileSync(page, 'utf8');
    assert.doesNotMatch(html, /<script src/);
    assert.equal(html.match(/<script>/g).length, 3);
    assert.ok(html.includes('\\u003c/script>\\u003cscript>$& 结束'));
    const saved = readFileSync(page, 'utf8');
    writeFileSync(file, '坏数据');
    assert.equal(run('snapshot', page).status, 1);
    assert.equal(readFileSync(page, 'utf8'), saved);
    assert.deepEqual(readdirSync(dir).sort(), ['data.js', 'snapshot.html']);
  } finally {
    rmSync(dir, { recursive: true });
  }
});
