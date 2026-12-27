// Synthetic UE page on loopback. No engine, account or real save is involved.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const webOrigin = process.env.ANIFY_UE_WEB_ORIGIN!;
const scenePort = Number(process.env.ANIFY_UE_SCENE_PORT);

const defaults = { behavior: 'normal' };
let state = { ...defaults };
let alive = 0;
let opened = 0;

// The page that `node --run dev` shows without a web package. The server counts instances by /alive, which only ends with the document.
const PAGE = readFileSync(new URL('../../../../tools/local/scene/index.html', import.meta.url), 'utf8');
const page = () => PAGE.replace('<head>', `<head><script>window.behavior = ${JSON.stringify(state.behavior)}; void fetch('/alive');</script>`);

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
