import { isFirebaseFunctionsApiPath, proxyFirebaseFunctionsRequest } from './firebase-api.ts';
import playerRoutes from './routes/v1/player.ts';
import adminRoutes from './routes/v1/admin.ts';
import worldsRoutes from './routes/v1/worlds.ts';
import moduleRoutes from './routes/v1/modules.ts';
import { json, empty, corsHeaders, withCors } from './http.ts';
import { adventureMediaRoute, serveAsset } from './routes/media.ts';
import { handleMcp } from './mcp.ts';

const MCP_PATH = '/mcp';

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, env);
  },
};

export default worker;

/** @internal Exported only to exercise the Worker boundary without a network listener. */
export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);

  if (request.method === 'OPTIONS' && isCorsPath(url.pathname)) {
    return empty(204, corsHeaders(env, request.headers.get('origin')));
  }

  if (request.method === 'GET' && url.pathname === '/health') {
    return json({
      status: 'ok',
      service: 'anify-engine-mcp',
      version: env.CF_VERSION_METADATA?.tag,
    });
  }

  if (url.pathname === '/api/v1/adventure-media' || url.pathname.startsWith('/api/v1/adventure-media/')) {
    return adventureMediaRoute(request, env);
  }

  if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname.startsWith('/r2/')) {
    return serveAsset(request, env);
  }

  if (url.pathname === '/api/v1/worlds' || url.pathname.startsWith('/api/v1/worlds/')) {
    return withCors(await handleWorldsRoute(request, env), request, env);
  }

  if (url.pathname === '/api/v1/rooms' || url.pathname === '/api/v1/characters') {
    return withCors(await moduleRoutes.fetch(request, env), request, env);
  }

  if (url.pathname.startsWith('/api/v1/admin/')) {
    url.pathname = url.pathname.slice('/api/v1/admin'.length);
    return withCors(await adminRoutes.fetch(new Request(url, request), env), request, env);
  }

  if (url.pathname.startsWith('/api/v1/player/')) {
    return withCors(await handlePlayerRoute(request, env), request, env);
  }

  if (isFirebaseFunctionsApiPath(url.pathname)) {
    return withCors(await proxyFirebaseFunctionsRequest(request, env.FIREBASE_PROJECT_ID), request, env);
  }

  if (url.pathname === MCP_PATH) {
    return withCors(await handleMcp(request, env), request, env);
  }

  return withCors(json({ error: 'Not found.' }, 404), request, env);
}

async function handleWorldsRoute(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  url.pathname = url.pathname.slice('/api/v1/worlds'.length) || '/';
  return await worldsRoutes.fetch(new Request(url, request), env);
}

async function handlePlayerRoute(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  url.pathname = url.pathname.slice('/api/v1/player'.length) || '/';
  return await playerRoutes.fetch(new Request(url, request), env);
}

function isCorsPath(pathname: string): boolean {
  return pathname === MCP_PATH
    || pathname === '/api/v1/adventure-media'
    || pathname.startsWith('/api/v1/adventure-media/')
    || pathname === '/api/v1/worlds'
    || pathname === '/api/v1/rooms'
    || pathname === '/api/v1/characters'
    || pathname.startsWith('/api/v1/worlds/')
    || pathname.startsWith('/api/v1/player/')
    || isFirebaseFunctionsApiPath(pathname);
}
