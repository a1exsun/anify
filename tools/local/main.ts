// node --run dev [-- --port 6100] [-- --reset] [-- --at battle] [-- --empty]

import { readdirSync, rmSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { LOCAL_TOKEN } from './auth.ts';
import { createChatGPT } from './chatgpt.ts';
import { createContext } from './context.ts';
import { startLocal } from './local.ts';
import { createStates, STATES } from './states.ts';

const { values } = parseArgs({ options: { port: { type: 'string', default: '5173' }, reset: { type: 'boolean', default: false }, at: { type: 'string' }, empty: { type: 'boolean', default: false } } });
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1024 || port > 65_531) fail('--port 需要 1024 到 65531 之间的数字。');
if (values.at && !STATES.some(({ id }) => id === values.at)) fail(`--at 可以是：${STATES.map(({ id }) => id).join('、')}。`);

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

/** A server on any address of this machine counts, also one that would not stop ours from listening next to it. */
const taken = async (number: number) => (await Promise.all(['127.0.0.1', '::1'].map((host) => new Promise<boolean>((resolve) => {
  const socket = connect(number, host, () => { socket.destroy(); resolve(true); }).once('error', () => resolve(false));
})))).includes(true);

const names = ['网页', 'Studio', '接口和登录', '公寓', '小游戏'];
const busy = [];
for (const [index, name] of names.entries()) if (await taken(port + index)) busy.push(`${port + index}（${name}）`);
if (busy.length) fail(`端口已被别的程序占用：${busy.join('、')}。\n关掉它，或者换一套端口：node --run dev -- --port ${port + 1000}`);

const CHATGPT = 'chatgpt.json';
let context = createContext(port);
const empty = values.empty || context.empty;
if (values.at && empty) fail('--at 需要 worlds/ 里有世界，也不能和 --empty 一起用。');
if (values.reset) {
  // The sign-in with ChatGPT is no data of the game. It ends in the settings, where it is also withdrawn.
  for (const name of readdirSync(context.state)) if (name !== CHATGPT) rmSync(join(context.state, name), { recursive: true });
  context = createContext(port);
}

console.log('正在启动……');
const local = await startLocal({ ...context, empty });
const states = createStates(context, local.restart);
local.serveStates(states.handle);
// The tests put a stand-in in place of OpenAI.
const openai = process.env.ANIFY_LOCAL_OPENAI;
local.serveChatGPT(createChatGPT({ file: join(context.state, CHATGPT), web: context.origins.web, ...(openai && { auth: openai, api: `${openai}/v1` }) }));
// The states are played in the home world.
if (!empty) states.prepare();
const path = values.at ? await states.jump(values.at) : '';
console.log(`
  打开      ${context.origins.web}${path}
  跳到状态  ${context.origins.web}/__local/go/battle，还有 ${STATES.map(({ id }) => id).filter((id) => id !== 'battle').join('、')}
  创作台    ${context.origins.studio}
  创作模组  ${context.origins.studio}/mcp，填到电脑上任何 AI 的 MCP 设置里，请求头是 Authorization: Bearer ${LOCAL_TOKEN}
  合并模组  ${context.origins.web}/__local/merge/1，1 换成提交后得到的 PR 编号；撤回是 /__local/revert/房间或世界的编号
  测试账号  ${context.account.email}  密码 ${context.account.password}
  邮件      不会真的发出，验证邮箱和重设密码的链接打印在这里
  数据      ${context.state}，加 --reset 清空
  停止      Ctrl+C
`);
