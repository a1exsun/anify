// Only the nine published opening images. Do not forward cookies, query parameters or credentials.
export async function servePrologueImage(request: Request, fetchSource: typeof fetch = fetch): Promise<Response> {
  const filename = /^\/assets\/prologue\/([1-9]\.png)$/.exec(new URL(request.url).pathname)?.[1];
  if (!filename) return new Response(null, { status: 404 });
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 });
  const response = await fetchSource(`https://cdn.jsdelivr.net/gh/oiy-ai/anify-assets@dev/intro/${filename}`, {
    method: request.method, redirect: 'manual',
  });
  if (response.status !== 200 || response.headers.get('content-type')?.split(';')[0] !== 'image/png') {
    await response.body?.cancel();
    return new Response(null, { status: 502 });
  }
  return new Response(response.body, { headers: {
    'content-type': 'image/png', 'cache-control': 'public, max-age=3600',
    'cross-origin-resource-policy': 'same-origin', 'x-content-type-options': 'nosniff',
  } });
}
