import { EMAIL_NOT_VERIFIED } from './auth.ts';

export function json(body: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      ...headers,
    },
  });
}

export function empty(status: number, headers: HeadersInit = {}): Response {
  return new Response(null, { status, headers });
}

/** Resolve the single allowed origin from a comma-separated list, matching
 * the request Origin header if present. This lets multiple trusted web
 * origins (e.g. the Cloudflare worker URL and a custom domain) both reach
 * the engine over CORS without the browser rejecting the response. */
function corsOrigin(originHeader: string | null | undefined, env: Partial<Pick<Env, 'CORS_ORIGIN'>>): string {
  const origins = env.CORS_ORIGIN?.split(',').map((o) => o.trim()).filter(Boolean) ?? [];
  if (originHeader && origins.some((o) => o === originHeader)) {
    return originHeader;
  }
  return origins[0] ?? '*';
}

export function corsHeaders(env: Partial<Pick<Env, 'CORS_ORIGIN'>>, originHeader?: string | null): HeadersInit {
  return {
    'access-control-allow-origin': corsOrigin(originHeader, env),
    'access-control-allow-methods': 'DELETE,GET,HEAD,OPTIONS,PATCH,POST,PUT',
    'access-control-allow-headers': 'authorization, content-type, idempotency-key, mcp-protocol-version',
  };
}

/** Append CORS headers to browser-facing route responses. */
export function withCors(response: Response, request: Request, env: Pick<Env, 'CORS_ORIGIN'>): Response {
  const headers = new Headers(response.headers);
  const cors = corsHeaders(env, request.headers.get('origin'));
  for (const [k, v] of Object.entries(cors)) {
    headers.set(k, v);
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function noStoreHeaders(env: Env): HeadersInit {
  return {
    ...corsHeaders(env),
    'cache-control': 'no-store',
  };
}

export function unauthorized(description: string, env: Env): Response {
  return json(
    { error: 'invalid_token', error_description: description },
    401,
    {
      ...noStoreHeaders(env),
      'WWW-Authenticate': `Bearer realm="Anify Engine MCP", error="invalid_token", error_description="${description}"`,
    },
  );
}

export function authRefused(error: unknown, env: Env): Response {
  return error instanceof Error && error.message === EMAIL_NOT_VERIFIED
    ? json({ error: EMAIL_NOT_VERIFIED }, 403, noStoreHeaders(env))
    : unauthorized('Missing or invalid access token', env);
}
