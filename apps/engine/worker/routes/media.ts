import { mediaResult, verifyMediaAsset } from '../media-assets.ts';
import type { MediaJob } from '../media-model.ts';
import { adventureMediaStatus } from '../adventure-media.ts';
import { bearerToken, resolveAuthPayloadFromToken, type AuthPayload } from '../auth.ts';
import { json, withCors, authRefused } from '../http.ts';

export async function adventureMediaRoute(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);

  if (request.method === 'GET' && url.pathname === '/api/v1/adventure-media') {
    let user: AuthPayload;
    try { user = await resolveAuthPayloadFromToken(bearerToken(request.headers.get('authorization')) ?? '', env); }
    catch (error) { return withCors(authRefused(error), request, env); }
    const sessionId = url.searchParams.get('adventure_session_id') ?? '';
    const limitText = url.searchParams.get('limit') ?? '40';
    const limit = Number(limitText);
    if (!sessionId || sessionId.length > 200 || !/^[1-9]\d{0,2}$/.test(limitText) || limit > 100
      || [...url.searchParams.keys()].some((key) => !['adventure_session_id', 'limit'].includes(key))
      || url.searchParams.getAll('adventure_session_id').length !== 1
      || url.searchParams.getAll('limit').length > 1)
      return withCors(json({ error: 'Invalid media history query.' }, 400), request, env);
    if (!env.ADVENTURE_MEDIA || !env.ANIFY_MEDIA_SIGNING_KEY || env.ANIFY_MEDIA_SIGNING_KEY.length < 32)
      return withCors(json({ error: 'Media service unavailable.' }, 503), request, env);
    const jobs: MediaJob[] = await env.ADVENTURE_MEDIA.getByName(user.uid).recent(sessionId, limit);
    const tasks = await Promise.all(jobs.map(async (job) => ({
      ...await mediaResult(job, user.uid, env.ANIFY_MEDIA_ORIGIN ?? url.origin, env.ANIFY_MEDIA_SIGNING_KEY!),
      ...(job.illustration ? { illustration: job.illustration } : {}),
      adventure_session_id: job.adventure_session_id,
      created_at: job.created_at,
      updated_at: job.updated_at,
    })));
    return withCors(json({ tasks }, 200, { 'Cache-Control': 'private, no-store' }), request, env);
  }

  const mediaPath = /^\/api\/v1\/adventure-media\/([0-9a-f-]{36})(\/asset)?$/.exec(url.pathname);
  if (mediaPath && ['GET', 'HEAD'].includes(request.method)) {
    if (!env.ADVENTURE_MEDIA) return withCors(json({ error: 'Media service unavailable.' }, 503), request, env);
    if (mediaPath[2]) {
      const uid = url.searchParams.get('uid');
      const secondsLeft = uid && uid.length <= 128 ? await verifyMediaAsset(uid, mediaPath[1], url, env.ANIFY_MEDIA_SIGNING_KEY ?? '') : 0;
      if (!uid || !secondsLeft) return new Response('Not found', { status: 404 });
      const job = await env.ADVENTURE_MEDIA.getByName(uid).get(mediaPath[1]);
      const [type, extension] = job?.kind === 'video' ? ['video/mp4', 'mp4'] : ['image/png', 'png'];
      if (!job || job.status !== 'completed' || job.asset_key !== `private-adventure-media/${job.task_id}.${extension}`) return new Response('Not found', { status: 404 });
      const file = await env.ANIFY_MEDIA_ASSETS?.head(job.asset_key);
      if (!file || file.httpMetadata?.contentType !== type) return new Response('Not found', { status: 404 });
      const headers = new Headers({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
      // An If-Range condition that names another file asks for the whole one.
      const range = job.kind === 'video' && request.method === 'GET' && [null, file.httpEtag].includes(request.headers.get('if-range'))
        ? byteRange(request.headers.get('range'), file.size) : undefined;
      if (range === null) {
        headers.set('Content-Range', `bytes */${file.size}`);
        return new Response('Range not satisfiable', { status: 416, headers });
      }
      const object = request.method === 'HEAD' ? null : await env.ANIFY_MEDIA_ASSETS!.get(job.asset_key, { range });
      if (request.method === 'GET' && !object) return new Response('Not found', { status: 404 });
      headers.set('Cache-Control', `private, max-age=${secondsLeft}, immutable`);
      headers.set('Content-Type', type);
      headers.set('Content-Length', String(range?.length ?? file.size));
      if (job.kind === 'video') {
        headers.set('Accept-Ranges', 'bytes');
        // Chrome keeps parts of a file only when they carry a strong validator.
        headers.set('ETag', file.httpEtag);
      }
      if (range) headers.set('Content-Range', contentRange(range, file.size));
      // The signature is the authorization, so a page isolated by COEP may embed the verified file.
      headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
      return withCors(new Response(object?.body ?? null, { status: range ? 206 : 200, headers }), request, env);
    }
    let user: AuthPayload;
    try { user = await resolveAuthPayloadFromToken(bearerToken(request.headers.get('authorization')) ?? '', env); }
    catch (error) { return withCors(authRefused(error), request, env); }
    try { return withCors(json(await adventureMediaStatus({ task_id: mediaPath[1] }, user.uid, env, url.origin), 200, { 'Cache-Control': 'private, no-store' }), request, env); }
    catch { return withCors(json({ error: 'Media task not found.' }, 404), request, env); }
  }

  const mediaCancelPath = /^\/api\/v1\/adventure-media\/([0-9a-f-]{36})\/cancel$/.exec(url.pathname);
  if (mediaCancelPath && request.method === 'POST') {
    if (!env.ADVENTURE_MEDIA || !env.ANIFY_MEDIA_SIGNING_KEY) {
      return withCors(json({ error: 'Media service unavailable.' }, 503), request, env);
    }
    let user: AuthPayload;
    try { user = await resolveAuthPayloadFromToken(bearerToken(request.headers.get('authorization')) ?? '', env); }
    catch (error) { return withCors(authRefused(error), request, env); }
    const job = await env.ADVENTURE_MEDIA.getByName(user.uid).cancel(mediaCancelPath[1]);
    if (!job) return withCors(json({ error: 'Media task not found.' }, 404), request, env);
    return withCors(
      json(await mediaResult(job, user.uid, env.ANIFY_MEDIA_ORIGIN ?? url.origin, env.ANIFY_MEDIA_SIGNING_KEY), 200, { 'Cache-Control': 'private, no-store' }),
      request,
      env,
    );
  }
  return withCors(json({ error: 'Not found.' }, 404), request, env);
}

/** Serve canonical R2 object keys through the same-origin asset gateway. */
export async function serveAsset(request: Request, env: Env): Promise<Response> {
  if (!env.GS_ASSETS) {
    console.error('[R2] GS_ASSETS not configured');
    return new Response('R2 not configured', { status: 500 });
  }
  let key: string;
  try {
    key = decodeURIComponent(new URL(request.url).pathname.slice('/r2/'.length));
  } catch {
    return new Response('Invalid asset path encoding', { status: 400 });
  }
  if (key.startsWith('private-adventure-media/')) return new Response('Not found', { status: 404 });
  try {
    // Byte ranges let browsers stream media; Safari only plays video from ranged responses.
    const object = await env.GS_ASSETS.get(key, { range: request.headers });
    if (!object) return new Response(`Not found: ${key}`, { status: 404 });
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set('Cache-Control', 'public, max-age=31536000');
    // Studio reads Live2D files from another host. Nothing here is private or depends on the caller.
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('Accept-Ranges', 'bytes');
    // This is the origin of the website, so a file opened as a page must not run as one.
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Content-Security-Policy', 'sandbox');
    if (!headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/octet-stream');
    }
    const body = object.body;
    if (!body) return new Response(`File body empty for: ${key}`, { status: 500 });
    const range = request.headers.has('range') ? object.range : undefined;
    if (range) headers.set('Content-Range', contentRange(range, object.size));
    return new Response(request.method === 'HEAD' ? null : body, { status: range ? 206 : 200, headers });
  } catch (e) {
    console.error('[R2] error:', e);
    return new Response(`R2 error: ${e}`, { status: 500 });
  }
}

/** The single byte range to serve: undefined when the header must be ignored, null when it cannot be satisfied. */
function byteRange(header: string | null, size: number): { offset: number; length: number } | null | undefined {
  const [, first, last] = /^bytes=(\d*)-(\d*)$/i.exec(header ?? '') ?? [];
  if ((!first && !last) || (first && last && Number(last) < Number(first))) return undefined;
  const offset = first ? Number(first) : Math.max(0, size - Number(last));
  const end = first && last ? Math.min(Number(last), size - 1) : size - 1;
  return offset < size ? { offset, length: end - offset + 1 } : null;
}

// R2 resolves served ranges to offset and length and still reports an undefined suffix key.
function contentRange(range: R2Range, size: number): string {
  const { offset, length, suffix } = range as { offset?: number; length?: number; suffix?: number };
  const start = suffix === undefined ? offset ?? 0 : size - suffix;
  const end = suffix === undefined && length !== undefined ? start + length - 1 : size - 1;
  return `bytes ${start}-${end}/${size}`;
}
