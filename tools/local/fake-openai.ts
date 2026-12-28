// Stands for OpenAI in the tests of chatgpt.ts: the sign-in, the tokens and the models of a ChatGPT plan, as its documentation
// described them on 2026-12-28. It refuses what the real one does not take, and answers with the fixed replies of models.ts.

import { createHash, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { fakeModel } from './models.ts';

const PLAN = 'chatgpt.tokens.use.direct';
const RESOURCE = 'https://api.openai.com/v1';
const UNSUPPORTED = ['background', 'conversation', 'max_output_tokens', 'max_tool_calls', 'metadata', 'moderation', 'multi_agent', 'previous_response_id', 'prompt', 'prompt_cache_retention', 'safety_identifier', 'temperature', 'top_logprobs', 'top_p', 'truncation', 'user'];

export async function startFakeOpenAI() {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...await exportJWK(publicKey), alg: 'RS256', kid: 'fake', use: 'sig' };
  /** What the next answers are. */
  const next = {
    person: { sub: 'user-1', email: 'first@example.com' },
    allows: 'everything' as 'everything' | 'nothing' | 'no plan',
    nonce: undefined as string | undefined,
    lifetime: 3600,
    revokes: true,
    /** Instead of a reply of the model. */
    answer: undefined as (() => Response) | undefined,
  };
  const seen = { authorize: [] as Record<string, string>[], token: [] as Record<string, string>[], revoked: [] as string[], responses: [] as any[] };
  const codes = new Map<string, Record<string, string>>();
  const access = new Set<string>();
  const refresh = new Set<string>();
  const formOf = async (request: Request) => Object.fromEntries(new URLSearchParams(await request.text()));
  const no = (status: number, code: string) => Response.json({ error: { code, message: `The fake says ${code}.`, param: null } }, { status });

  function authorize(query: Record<string, string>): Response {
    seen.authorize.push(query);
    const back = new URL(query.redirect_uri!);
    if (back.hostname !== '127.0.0.1' || back.pathname !== '/auth/callback' || !/^urn:uuid:/.test(query.ext_agent_host_id!) || query.resource !== RESOURCE || query.code_challenge_method !== 'S256') return no(400, 'invalid_request');
    if (next.allows === 'nothing') back.search = String(new URLSearchParams({ error: 'access_denied', state: query.state! }));
    else {
      const isNew = query.client_id === 'dynamic_agent_client';
      const client_id = isNew ? `oaiapp_${randomUUID()}` : query.client_id!;
      const code = randomUUID();
      codes.set(code, { ...query, client_id });
      back.search = String(new URLSearchParams({ code, state: query.state!, ...(isNew && { client_id }) }));
    }
    return new Response(null, { status: 302, headers: { location: back.href } });
  }

  async function token(form: Record<string, string>): Promise<Response> {
    seen.token.push(form);
    const asked = codes.get(form.code!);
    codes.delete(form.code!);
    if (form.resource !== RESOURCE) return no(400, 'invalid_target');
    if (form.grant_type === 'refresh_token' ? !refresh.delete(form.refresh_token!)
      : !asked || asked.client_id !== form.client_id || asked.redirect_uri !== form.redirect_uri || createHash('sha256').update(form.code_verifier!).digest('base64url') !== asked.code_challenge) {
      return Response.json({ error: 'invalid_grant' }, { status: 400 });
    }
    const [access_token, refresh_token] = [`access-${randomUUID()}`, `refresh-${randomUUID()}`];
    access.add(access_token);
    refresh.add(refresh_token);
    const { sub, email } = next.person;
    return Response.json({
      access_token, refresh_token, token_type: 'Bearer', expires_in: next.lifetime,
      scope: `openid profile email offline_access resource.invoke${next.allows === 'everything' ? ` ${PLAN}` : ''}`,
      id_token: await new SignJWT({ email, nonce: next.nonce ?? asked?.nonce }).setProtectedHeader({ alg: 'RS256', kid: 'fake' })
        .setIssuer(origin).setAudience(form.client_id!).setSubject(sub).setIssuedAt().setExpirationTime('1h').sign(privateKey),
    });
  }

  async function respond(request: Request): Promise<Response> {
    const body: any = await request.json();
    seen.responses.push(body);
    if (next.answer) return next.answer();
    const isWrong = body.store !== false || body.stream !== true || !Array.isArray(body.input) || UNSUPPORTED.some((field) => field in body)
      || body.input.some((item: any) => item.role === 'system' || (item.type === 'function_call' && !item.namespace)) || body.tools?.some(({ type }: any) => type !== 'namespace');
    return isWrong ? no(400, 'subscription_sharing_unsupported_capability') : fakeModel(new Request(request.url, { method: 'POST', headers: request.headers, body: JSON.stringify(body) }));
  }

  async function answer(request: Request): Promise<Response> {
    const { pathname, searchParams } = new URL(request.url);
    if (pathname === '/.well-known/jwks.json') return Response.json({ keys: [jwk] });
    if (pathname === '/api/accounts/authorize') return authorize(Object.fromEntries(searchParams));
    if (pathname === '/api/accounts/oauth/token') return token(await formOf(request));
    if (pathname === '/api/accounts/oauth/revoke') {
      const form = await formOf(request);
      if (!next.revokes) return new Response(null, { status: 503 });
      refresh.delete(form.token!);
      seen.revoked.push(form.token!);
      return new Response(null);
    }
    if (!access.has(request.headers.get('authorization')?.replace('Bearer ', '') ?? '')) return no(401, 'subscription_sharing_invalid_user');
    if (pathname === '/v1/models') return Response.json({ models: [
      { slug: 'fixed-reply', display_name: 'Fixed Reply', visibility: 'list' }, { slug: 'internal', display_name: 'Internal', visibility: 'hide' },
    ] });
    if (pathname === '/v1/responses' && request.method === 'POST') return respond(request);
    return no(403, 'subscription_sharing_route_not_supported');
  }

  const bodyOf = (request: IncomingMessage) => request.method === 'POST' && { body: Readable.toWeb(request) as ReadableStream, duplex: 'half' };
  const server = createServer((request, response) => void (async () => {
    const reply = await answer(new Request(new URL(request.url!, origin), { method: request.method, headers: request.headers as Record<string, string>, ...bodyOf(request) } as RequestInit));
    response.writeHead(reply.status, Object.fromEntries(reply.headers));
    if (reply.body) for await (const chunk of reply.body as any) response.write(chunk);
    response.end();
  })().catch(() => response.destroy()));
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    origin, next, seen,
    /** As if the player had removed Anify in the settings of ChatGPT. */
    disconnect() { access.clear(); refresh.clear(); },
    close() { server.close(); server.closeAllConnections(); },
  };
}

// The tests of the web start it as a program, because their checks run without the packages of this folder.
if (import.meta.main) console.log((await startFakeOpenAI()).origin);
