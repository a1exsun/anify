// Test-only gateway between the Vite dev server and a local Engine. It is the single place that knows a synthetic token.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

const LOOPBACK_ORIGIN = /^http:\/\/(?:localhost|127\.0\.0\.1):\d+$/;
const ROUTES = new Set(['GET /api/game-points', 'POST /api/game-points/launch']);
const APP_E2E_BEARER = 'Bearer local-e2e-token';

interface GatewayOptions {
  engineOrigin: string;
  /** Read for every request, so a Node fixture can switch the synthetic player without telling the browser. */
  playerToken: () => string;
}

export function createGameGateway({ engineOrigin, playerToken }: GatewayOptions): Server {
  if (!LOOPBACK_ORIGIN.test(engineOrigin)) throw new Error('The test gateway only forwards to a loopback Engine.');
  return createServer((request, response) => {
    forward(request, response, engineOrigin, playerToken).catch(() => send(response, 502, { error: 'Local Engine is unavailable' }));
  });
}

async function forward(request: IncomingMessage, response: ServerResponse, engineOrigin: string, playerToken: () => string): Promise<void> {
  if (!ROUTES.has(`${request.method} ${request.url}`)) return send(response, 404, { error: 'Not found' });
  // Only the app's own client in E2E mode is mapped; any other identity is refused rather than rewritten.
  if (request.headers.authorization !== APP_E2E_BEARER) return send(response, 401, { error: 'Unknown identity' });

  let body: string | undefined;
  if (request.method === 'POST') {
    const value = await readJson(request);
    const { pointId } = value ?? {};
    if (!value || Object.keys(value).length !== 1 || typeof pointId !== 'string') return send(response, 400, { error: 'Invalid body' });
    body = JSON.stringify({ pointId });
  }
  const upstream = await fetch(`${engineOrigin}${request.url}`, {
    method: request.method,
    headers: { accept: 'application/json', authorization: `Bearer ${playerToken()}`, 'content-type': 'application/json' },
    body,
    redirect: 'error',
  });
  send(response, upstream.status, await upstream.json());
}

async function readJson(request: IncomingMessage): Promise<Record<string, unknown> | null> {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 4096) return null;
  }
  try {
    const value: unknown = JSON.parse(body);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'cache-control': 'no-store', 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
}

if (import.meta.main) {
  const { ANIFY_GAME_ENGINE_ORIGIN, ANIFY_GAME_GATEWAY_PORT, ANIFY_GAME_PLAYER_TOKEN } = process.env;
  if (!ANIFY_GAME_ENGINE_ORIGIN || !ANIFY_GAME_GATEWAY_PORT || !ANIFY_GAME_PLAYER_TOKEN) {
    throw new Error('Set ANIFY_GAME_ENGINE_ORIGIN, ANIFY_GAME_GATEWAY_PORT and ANIFY_GAME_PLAYER_TOKEN.');
  }
  createGameGateway({ engineOrigin: ANIFY_GAME_ENGINE_ORIGIN, playerToken: () => ANIFY_GAME_PLAYER_TOKEN })
    .listen(Number(ANIFY_GAME_GATEWAY_PORT), '127.0.0.1');
}
