// Synthetic isolated game origin (localhost) with one game. The same port on 127.0.0.1 is another site, where the tests control it.
import { createServer } from 'node:http';

const port = Number(process.env.ANIFY_GAME_PORT);
const webOrigin = process.env.ANIFY_GAME_WEB_ORIGIN;
const gameOrigin = `http://localhost:${port}`;
const control = `127.0.0.1:${port}`;
const FOLDER = `/test-game/${'c'.repeat(64)}/`;
const GAMES = [{ pointId: `game:${'a'.repeat(32)}`, title: { zh: '测试游戏', en: 'Test game' }, entry: `${FOLDER}index.html` }];

const defaults = { escape: false, listed: true, missing: false };
let state = { ...defaults };
let log: { host?: string; path?: string; cookie?: string; authorization?: string; referer?: string }[] = [];

const PAGE = `<!doctype html><html lang="zh"><meta charset="utf-8"><title>game</title><body style="background:#14532d;color:#fff">
<p id="asset"></p><p id="isolated"></p><p id="messages"></p><p id="blocked"></p><p id="reachable"></p><p id="played"></p>
<button id="exit">child exit</button><button id="leave">leave</button><button id="play">出牌</button><div id="hand"></div><script src="game.js"></script></body></html>`;
const script = () => `
const note = (id, value) => { document.getElementById(id).textContent += value + ' '; };
note('asset', 'loaded');
note('isolated', crossOriginIsolated);
for (const [name, probe] of Object.entries({
  parent: () => parent.document, cookie: () => document.cookie, storage: () => localStorage,
})) { try { probe(); note('reachable', name); } catch { note('blocked', name); } }

const style = (element, value) => { for (const [key, item] of Object.entries(value)) element.style[key] = item; };
style(document.body, { margin: '0' });
let selected = null;
const play = document.getElementById('play');
style(play, { position: 'fixed', right: '0', bottom: '64px', height: '44px', width: '72px' });
play.onclick = () => { if (selected) note('played', selected); selected = null; };
const hand = document.getElementById('hand');
style(hand, { position: 'fixed', left: '0', right: '0', bottom: '0', height: '60px', display: 'flex' });
for (let tile = 1; tile <= 14; tile += 1) {
  const button = document.createElement('button');
  button.textContent = String(tile);
  style(button, { flex: '1', minWidth: '0', padding: '0' });
  button.onclick = () => { selected = tile; };
  hand.append(button);
}

const channel = new MessageChannel();
channel.port1.onmessage = ({ data }) => note('messages', data.type);
document.getElementById('exit').onclick = () => {
  channel.port1.postMessage({ type: 'anify.game.exit', v: 1 });
  channel.port1.postMessage({ type: 'anify.game.exit', v: 1 });
};
parent.postMessage({ type: 'anify.game.ready', v: 1 }, '*', [channel.port2]);
${state.escape ? `document.getElementById('leave').onclick = () => { location.href = 'http://${control}/escaped'; };` : ''}`;

createServer(async (request, response) => {
  const { host, cookie, authorization, referer } = request.headers;
  const path = request.url ?? '/';
  // Only the tests control it; browsers always send fetch metadata.
  if (host === control && path === '/control' && !request.headers['sec-fetch-mode']) {
    let body = '';
    for await (const chunk of request) body += chunk;
    if (body) {
      const { reset, ...patch } = JSON.parse(body) as Partial<typeof defaults> & { reset?: boolean };
      if (reset) log = [];
      state = { ...(reset ? defaults : state), ...patch };
    }
    return void response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(log));
  }
  log.push({ host, path, cookie, authorization, referer });
  if (host !== control && path === '/games.json') {
    return void response.writeHead(200, { 'access-control-allow-origin': '*', 'cache-control': 'no-cache', 'content-type': 'application/json', 'cross-origin-resource-policy': 'cross-origin' })
      .end(JSON.stringify({ games: state.listed ? GAMES : [] }));
  }
  const html = path === `${FOLDER}index.html`;
  if (host === control || state.missing || !(html || path === `${FOLDER}game.js`)) return void response.writeHead(404, { 'cross-origin-resource-policy': 'same-origin' }).end();
  // The headers of apps/studio/worker/isolated.ts.
  response.writeHead(200, {
    'cache-control': 'no-store',
    'content-security-policy': `sandbox allow-scripts; default-src 'none'; script-src ${gameOrigin}${FOLDER}; connect-src 'none'; worker-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors ${webOrigin}`,
    'content-type': html ? 'text/html' : 'text/javascript',
    'cross-origin-resource-policy': 'cross-origin',
    ...(html && { 'cross-origin-embedder-policy': 'require-corp' }),
  }).end(html ? PAGE : script());
}).listen(port, '127.0.0.1');
