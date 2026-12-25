const FIREBASE_FUNCTIONS_API_ORIGIN = 'https://us-central1-anify-oiy-ai.cloudfunctions.net/api';

const FIREBASE_FUNCTIONS_API_PATHS = new Set([
  '/api/account/billing/redeem-code',
  '/api/account/usage/events',
  '/api/account/usage/summary',
]);

export function isFirebaseFunctionsApiPath(pathname: string): boolean {
  return FIREBASE_FUNCTIONS_API_PATHS.has(pathname);
}

/** @internal Exported only for focused proxy mapping tests. */
export function buildFirebaseFunctionsUrl(requestUrl: string): URL {
  const sourceUrl = new URL(requestUrl);
  const upstreamUrl = new URL(FIREBASE_FUNCTIONS_API_ORIGIN);
  let apiPath: string;

  if (!isFirebaseFunctionsApiPath(sourceUrl.pathname)) {
    throw new Error(`Unsupported Firebase API path: ${sourceUrl.pathname}`);
  }

  if (sourceUrl.pathname.startsWith('/api/account/')) {
    apiPath = sourceUrl.pathname.replace(/^\/api\/account/u, '/account');
  } else {
    apiPath = sourceUrl.pathname.replace(/^\/api/u, '');
  }

  upstreamUrl.pathname = `${upstreamUrl.pathname.replace(/\/$/u, '')}${apiPath}`;
  upstreamUrl.search = sourceUrl.search;
  return upstreamUrl;
}

export async function proxyFirebaseFunctionsRequest(
  request: Request,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const upstreamUrl = buildFirebaseFunctionsUrl(request.url);

  try {
    return await fetchImpl(new Request(upstreamUrl, request));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    console.error('[firebase-api] request failed', {
      method: request.method,
      path: upstreamUrl.pathname,
      message,
    });

    return Response.json({ error: 'upstream_failed', message }, { status: 502 });
  }
}
