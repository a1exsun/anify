#!/usr/bin/env node
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import './model.js';

const { STATUS, EVIDENCE, validate, summarize, allTasks, previewed } = globalThis.ProgressModel;
const PREFIX = 'globalThis.ANIFY_PROGRESS = ';
const USAGE = `用法（在仓库根目录执行）：
  node tools/progress/cli.mjs check
  node tools/progress/cli.mjs set <任务 id> [选项]
  node tools/progress/cli.mjs preview <里程碑 id> <实测结果>   记录该里程碑已在新框架 Preview 实测，空文字表示撤销
  node tools/progress/cli.mjs snapshot <输出文件>              生成单文件离线快照

选项：
  --status <状态>           ${Object.keys(STATUS).join(' | ')}
  --progress <文字>         当前进展
  --blocker <文字>          阻塞原因，仅用于 blocked；改为其他状态时自动清空
  --evidence <类型:文字>    追加证据，可重复；类型为 ${Object.keys(EVIDENCE).join(' | ')}
  --file <路径>             改用另一份数据文件`;

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

let args;
try {
  args = parseArgs({
    allowPositionals: true,
    options: {
      status: { type: 'string' },
      progress: { type: 'string' },
      blocker: { type: 'string' },
      evidence: { type: 'string', multiple: true },
      file: { type: 'string', default: fileURLToPath(new URL('progress.data.js', import.meta.url)) },
    },
  });
} catch (error) {
  fail(`${error.message}\n\n${USAGE}`);
}
const { values, positionals: [command, id, note, ...extra] } = args;
const arity = { check: 0, set: 1, snapshot: 1, preview: 2 };
const given = [id, note].filter((v) => v !== undefined).length;
if (extra.length || !Object.hasOwn(arity, command) || given !== arity[command]) fail(USAGE);
const edits = command === 'set' || command === 'preview';
const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');

let data;
try {
  const source = readFileSync(values.file, 'utf8').trim();
  if (!source.startsWith(PREFIX) || !source.endsWith(';')) throw new Error(`须以“${PREFIX}”开头、分号结尾`);
  data = JSON.parse(source.slice(PREFIX.length, -1));
} catch (error) {
  fail(`无法读取数据：${error.message}`);
}

if (command === 'set') {
  const { status, progress, blocker, evidence } = values;
  if ([status, progress, blocker, evidence].every((v) => v === undefined)) fail(`没有要更新的内容\n\n${USAGE}`);
  const task = data.milestones?.flatMap((m) => m.tasks ?? []).find((t) => t.id === id);
  if (!task) fail(`找不到任务 ${id}`);

  if (status !== undefined) task.status = status;
  if (progress !== undefined) task.progress = progress;
  if (blocker !== undefined) task.blocker = blocker;
  else if (task.status !== 'blocked') task.blocker = '';
  for (const item of evidence ?? []) {
    const [, kind, text] = item.match(/^([^:：]*)[:：](.*)$/s) ?? fail(`证据格式应为 类型:文字，收到 ${item}`);
    task.evidence.push({ kind, text: text.trim(), at: now });
  }
  task.updatedAt = now;
}

if (command === 'preview') {
  const milestone = data.milestones?.find((m) => m.id === id);
  if (!milestone) fail(`找不到里程碑 ${id}`);
  milestone.preview = note.trim() ? { text: note.trim(), at: now } : null;
}

const errors = validate(data);
if (errors.length) fail(`${edits ? '未写入，' : ''}发现 ${errors.length} 个问题：\n- ${errors.join('\n- ')}`);

if (edits) {
  const draft = `${values.file}.tmp`;
  writeFileSync(draft, `${PREFIX}${JSON.stringify(data, null, 2)};\n`);
  renameSync(draft, values.file);
}

if (command === 'snapshot') {
  const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
  // 转义 <，数据里的文字就不可能提前结束 script 标签。
  const inline = {
    'model.js': read('model.js'),
    'progress.data.js': `${PREFIX}${JSON.stringify(data).replaceAll('<', '\\u003c')};`,
  };
  const html = read('index.html').replace(/<script src="([^"]+)"><\/script>/g, (_, name) => `<script>\n${inline[name]}\n</script>`);
  writeFileSync(id, html);
}

const line = (name, tasks) => {
  const { accepted, total, percent } = summarize(tasks);
  console.log(`${name}  ${total ? `${accepted}/${total} 已验收，${percent}%` : '尚未拆分任务，不计入总数'}`);
};
for (const m of data.milestones) line(`${m.code} ${m.title}`, m.tasks);
line('等权任务验收比例', allTasks(data));
console.log(`Preview 已实测的里程碑  ${previewed(data).map((m) => m.code).join('、') || '尚无'}`);
