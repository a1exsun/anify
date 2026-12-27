// Synthetic UE page and game page on loopback. No engine, game package, account or real save is involved.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const webOrigin = process.env.ANIFY_UE_WEB_ORIGIN!;
const scenePort = Number(process.env.ANIFY_UE_SCENE_PORT);
const gamePort = Number(process.env.ANIFY_UE_SCENE_GAME_PORT);
const TICKET = /^\/player\/[^/]+\/[0-9a-f]{64}\/(index\.html|bundle\.js)$/;

const defaults = { behavior: 'normal' };
let state = { ...defaults };
let alive = 0;
let opened = 0;

// The page that `node --run dev` shows without a web package. The server counts instances by /alive, which only ends with the document.
const PAGE = readFileSync(new URL('../../../../tools/local/scene/index.html', import.meta.url), 'utf8');
const page = () => PAGE.replace('<head>', `<head><script>window.behavior = ${JSON.stringify(state.behavior)}; void fetch('/alive');</script>`);

const GAME_PAGE = `<!doctype html><html lang="zh"><meta charset="utf-8"><title>game</title><body style="background:#14532d;color:#fff">
<p id="asset"></p><p id="isolated"></p><p id="played"></p><button id="play">出牌</button><div id="hand"></div><script src="bundle.js"></script></body></html>`;
const GAME_SCRIPT = `
document.getElementById('asset').textContent = 'loaded';
document.getElementById('isolated').textContent = String(crossOriginIsolated);
const style = (element, value) => { for (const [key, item] of Object.entries(value)) element.style[key] = item; };
style(document.body, { margin: '0' });
let selected = null;
const play = document.getElementById('play');
style(play, { position: 'fixed', right: '0', bottom: '64px', height: '44px', width: '72px' });
play.onclick = () => { if (selected) document.getElementById('played').textContent += selected + ' '; selected = null; };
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
parent.postMessage({ type: 'anify.game.ready', v: 1 }, '*', [channel.port2]);`;

createServer(async (request, response) => {
  const path = request.url ?? '/';
  if (path === '/control' && !request.headers['sec-fetch-mode']) {
    let body = '';
    for await (const chunk of request) body += chunk;
    if (body) state = { ...defaults, ...JSON.parse(body) as Partial<typeof defaults> };
    response.setHeader('content-type', 'application/json');
    return void response.end(JSON.stringify({ alive, opened }));
  }
  if (path === '/session') {
    response.setHeader('Access-Control-Allow-Origin', webOrigin);
    response.setHeader('Access-Control-Allow-Credentials', 'true');
    response.setHeader('Access-Control-Allow-Headers', 'Authorization');
    return void response.writeHead(204).end();
  }
  // Everything else is an API call that no test answered.
  if (path !== '/alive' && path !== '/index.html' && path !== '/scene-hosts.json') return void response.writeHead(502).end();
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  response.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  response.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  response.setHeader('Content-Security-Policy', `frame-ancestors ${webOrigin}`);
  if (path === '/alive') {
    alive += 1;
    response.once('close', () => { alive -= 1; });
    return response.flushHeaders();
  }
  if (path === '/scene-hosts.json') return void response.end(JSON.stringify({ origins: [webOrigin] }));
  opened += 1;
  response.setHeader('Content-Type', 'text/html');
  response.end(page());
}).listen(scenePort, 'localhost');

// The headers of Studio commit 014cb5fa, worker/game-packages/origin.ts, for a page written for this test.
createServer((request, response) => {
  const file = TICKET.exec(request.url ?? '')?.[1];
  if (!file) return void response.writeHead(404, { 'Cross-Origin-Resource-Policy': 'same-origin' }).end();
  const folder = `http://localhost:${gamePort}${request.url!.slice(0, -file.length)}`;
  const html = file === 'index.html';
  response.writeHead(200, {
    'Cache-Control': 'no-store',
    'Content-Security-Policy': `sandbox allow-scripts; default-src 'none'; script-src ${folder}; connect-src 'none'; worker-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors ${webOrigin}`,
    'Content-Type': html ? 'text/html' : 'text/javascript',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    ...(html && { 'Cross-Origin-Embedder-Policy': 'require-corp' }),
  });
  response.end(html ? GAME_PAGE : GAME_SCRIPT);
}).listen(gamePort, 'localhost');
