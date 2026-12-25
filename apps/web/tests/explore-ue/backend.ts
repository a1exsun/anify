// Synthetic UE page and game page on loopback. No engine, game package, account or real save is involved.
import { createServer } from 'node:http';

const webOrigin = process.env.ANIFY_UE_WEB_ORIGIN!;
const scenePort = Number(process.env.ANIFY_UE_SCENE_PORT);
const gamePort = Number(process.env.ANIFY_UE_SCENE_GAME_PORT);
const TICKET = /^\/player\/[^/]+\/[0-9a-f]{64}\/(index\.html|bundle\.js)$/;

const defaults = { behavior: 'normal' };
let state = { ...defaults };
let alive = 0;
let opened = 0;

const PAGE = () => `<!doctype html><html lang="zh"><meta charset="utf-8"><title>scene</title>
<body style="margin:0;background:#1e3a5f;color:#fff;font:16px system-ui">
<div style="position:fixed;right:8px;top:40%;width:45%"><p id="isolated"></p><p id="log"></p><div id="points"></div></div>
<script>
const isolated = crossOriginIsolated && new SharedArrayBuffer(8).byteLength === 8;
document.getElementById('isolated').textContent = String(isolated);
void fetch('/alive'); // The server counts instances by this request, which only ends with the document.
const channel = new MessageChannel();
const received = [];
window.send = (message) => channel.port1.postMessage({ v: 1, ...message });
const behavior = ${JSON.stringify(state.behavior)};
channel.port1.onmessage = ({ data }) => {
  received.push(data);
  document.getElementById('log').textContent = received.map(({ type }) => type.slice(12)).join(' ');
  if (data.points) document.getElementById('points').replaceChildren(...data.points.map(({ pointId, title }) => {
    const button = document.createElement('button');
    button.textContent = title;
    button.onclick = () => send({ type: 'anify.scene.activate', pointId });
    return button;
  }));
  if (data.type !== 'anify.scene.start') return;
  if (behavior === 'unsupported') send({ type: 'anify.scene.failed', code: 'unsupported' });
  else if (behavior === 'normal') send({ type: 'anify.scene.playable' });
};
window.received = received;
parent.postMessage({ type: 'anify.scene.ready', v: 1 }, ${JSON.stringify(webOrigin)}, [channel.port2]);
</script></body></html>`;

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
  // Everything else is an API call that no test answered.
  if (path !== '/alive' && path !== '/index.html') return void response.writeHead(502).end();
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
  opened += 1;
  response.setHeader('Content-Type', 'text/html');
  response.end(PAGE());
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
