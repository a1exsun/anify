// Synthetic player Engine (127.0.0.1) and isolated game origin (localhost) on one loopback port. No real data or identity.
import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';

import { createGameGateway } from './gateway.ts';

const port = Number(process.env.ANIFY_GAME_BACKEND_PORT);
const webOrigin = process.env.ANIFY_GAME_WEB_ORIGIN;
const engineHost = `127.0.0.1:${port}`;
const gameOrigin = `http://localhost:${port}`;
const DIGEST = 'c'.repeat(64);

const defaults = { behavior: 'normal', launchDelayMs: 0, launchStatus: 200, lifetimeSeconds: 3600, ticket: 'player', token: 'synthetic-b', upload: 'a'.repeat(32) as string | null };
let state = { ...defaults };
let tickets = new Map<string, number>();
let log: { host?: string; path?: string; cookie?: string; authorization?: string; referer?: string }[] = [];

const READY = `parent.postMessage({ type: 'anify.game.ready', v: 1 }, '*', [channel.port2]);`;
const BEHAVIORS: Record<string, string> = {
  normal: READY,
  duplicate: `${READY} const second = new MessageChannel(); parent.postMessage({ type: 'anify.game.ready', v: 1 }, '*', [second.port2]);`,
  forged: `parent.postMessage({ type: 'anify.game.ready', v: 1 }, '*'); parent.postMessage({ type: 'anify.game.ready', v: 2 }, '*', [channel.port2]);`,
  reload: `${READY} document.getElementById('leave').onclick = () => location.reload();`,
  escape: `${READY} document.getElementById('leave').onclick = () => { location.href = 'http://${engineHost}/escaped'; };`,
};
const bundle = () => `
const channel = new MessageChannel();
const note = (id, value) => { document.getElementById(id).textContent += value + ' '; };
channel.port1.onmessage = ({ data }) => note('messages', data.type);
document.getElementById('exit').onclick = () => {
  channel.port1.postMessage({ type: 'anify.game.exit', v: 1 });
  channel.port1.postMessage({ type: 'anify.game.exit', v: 1 });
};
for (const [name, probe] of Object.entries({
  parent: () => parent.document, cookie: () => document.cookie, storage: () => localStorage,
})) { try { probe(); note('reachable', name); } catch { note('blocked', name); } }
${BEHAVIORS[state.behavior]}`;
const PAGE = `<!doctype html><html lang="zh"><meta charset="utf-8"><title>game</title><body style="background:#14532d;color:#fff">
<p id="messages"></p><p id="blocked"></p><p id="reachable"></p><button id="exit">child exit</button><button id="leave">leave</button>
<script src="bundle.js"></script></body></html>`;

async function readBody(request: IncomingMessage): Promise<Record<string, unknown>> {
  let body = '';
  for await (const chunk of request) body += chunk;
  return JSON.parse(body || '{}') as Record<string, unknown>;
}

const server = createServer(async (request, response) => {
  const { host, cookie, authorization, referer } = request.headers;
  const path = request.url ?? '/';
  const json = (status: number, body: unknown) => {
    response.writeHead(status, { 'cache-control': 'no-store', 'content-type': 'application/json' });
    response.end(JSON.stringify(body));
  };
  if (host === engineHost && path === '/control') {
    // Only Node fixtures control the backend; browsers always send fetch metadata.
    if (request.headers['sec-fetch-mode']) return json(403, { error: 'Not available to browsers' });
    if (request.method === 'GET') return json(200, log);
    const { reset, ...patch } = await readBody(request);
    if (reset) {
      state = { ...defaults };
      tickets = new Map();
      log = [];
    }
    state = { ...state, ...patch };
    return json(200, state);
  }
  log.push({ host, path, cookie, authorization, referer });

  if (host === new URL(gameOrigin).host) {
    const match = /^(\/player\/[^/]+\/[0-9a-f]{64})\/(index\.html|bundle\.js)$/.exec(path);
    if (!match || (tickets.get(match[1]) ?? 0) <= Date.now() / 1000) return json(404, { error: 'Not found' });
    response.writeHead(200, {
      'cache-control': 'no-store',
      'cross-origin-embedder-policy': 'require-corp',
      'cross-origin-resource-policy': 'cross-origin',
      'content-security-policy': `default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; frame-ancestors ${webOrigin}`,
      'content-type': match[2] === 'index.html' ? 'text/html' : 'text/javascript',
    });
    return void response.end(match[2] === 'index.html' ? PAGE : bundle());
  }

  const account = { 'Bearer synthetic-b': 'b', 'Bearer synthetic-c': 'c' }[authorization ?? ''];
  if (!path.startsWith('/api/game-points')) return json(404, { error: 'Not found' });
  if (!account) return json(401, { error: 'Unknown identity' });
  const upload = account === 'b' ? state.upload : null;
  if (request.method === 'GET' && path === '/api/game-points') {
    return json(200, { points: upload ? [{ pointId: `game:${upload}`, kind: 'game', title: '立直麻将' }] : [] });
  }
  if (request.method === 'POST' && path === '/api/game-points/launch') {
    const { pointId } = await readBody(request);
    const { launchDelayMs, launchStatus, lifetimeSeconds, ticket } = state;
    if (launchDelayMs) await new Promise((resolve) => setTimeout(resolve, launchDelayMs));
    if (!upload || pointId !== `game:${upload}`) return json(404, { error: 'Not found' });
    if (launchStatus !== 200) return json(launchStatus, { error: 'Denied' });
    const expiry = Math.floor(Date.now() / 1000) + lifetimeSeconds;
    const prefix = `/${ticket}/${upload}.${randomUUID()}.1.${expiry}.${'S'.repeat(43)}/${DIGEST}`;
    tickets.set(prefix, expiry);
    return json(200, { entryUrl: `${gameOrigin}${prefix}/index.html` });
  }
  return json(404, { error: 'Not found' });
});
server.listen(port, '127.0.0.1');
createGameGateway({ engineOrigin: `http://${engineHost}`, playerToken: () => state.token })
  .listen(Number(process.env.ANIFY_GAME_GATEWAY_PORT), '127.0.0.1');
