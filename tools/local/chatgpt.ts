// Lets the creation page use the ChatGPT plan of the developer, through "Sign in with ChatGPT" for tools that run on the
// computer of their user: https://developers.openai.com/siwc/token-sharing-open-source. The tokens stay in one file and in
// this process. The page sees neither them nor their file, and whoever may ask here spends the plan of the developer.

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createRemoteJWKSet, jwtVerify } from 'jose';

type Tokens = { access: string; refresh: string; expiresAt: number };
/** OpenAI registers Anify anew for each account, and `id` is the client ID that it gave out for this one. */
type Account = {
  id: string;
  /** Both missing until a sign-in was finished. */
  subject?: string;
  email?: string;
  /** Missing while signed out. Only one account has them. */
  tokens?: Tokens;
  /** The player did not allow the use of the plan, so the next sign-in asks for it again. */
  declined?: boolean;
};
/** The account that was used last comes last. */
type Store = { host: string; accounts: Account[] };
/** Why the last sign-in or sign-out did not end as it should. */
type Problem = 'declined' | 'expired' | 'other_account' | 'failed' | 'not_revoked';

const PATH = '/__local/chatgpt';
const PLAN = 'chatgpt.tokens.use.direct';
const SCOPE = `openid profile email offline_access resource.invoke ${PLAN}`;
const RESOURCE = 'https://api.openai.com/v1';
/** The refresh token is of no more use. After any other failure it is kept. */
const SPENT = ['invalid_grant', 'invalid_refresh_token', 'token_expired', 'refresh_token_expired', 'refresh_token_invalidated', 'refresh_token_reused'];
/** Function tools are only taken inside a namespace. */
const NAMESPACE = 'anify';
/** How a reply ends that is whole or says itself what went wrong. Any other end is a reply that broke off. */
const END = /"type":\s*"(response\.(completed|failed)|error)"|"reason":\s*"content_filter"/;

class Refusal extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message = code) { super(message); this.status = status; this.code = code; }
}
const signedOut = () => new Refusal(401, 'chatgpt_signed_out', 'Nobody is signed in to ChatGPT.');
const random = () => randomBytes(32).toString('base64url');
const codeOf = (body: any): string | undefined => typeof body?.error === 'string' ? body.error : body?.error?.code;

export function createChatGPT({ file, web, auth = 'https://auth.openai.com', api = RESOURCE, print = console.log }: {
  /** Holds the tokens. */
  file: string;
  /** The origin of Web, the only one that may ask. */
  web: string;
  auth?: string;
  api?: string;
  print?: (line: string) => void;
}) {
  const store: Store = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { host: `urn:uuid:${randomUUID()}`, accounts: [] };
  const keys = createRemoteJWKSet(new URL(`${auth}/.well-known/jwks.json`));
  let problem: Problem | undefined;
  let closeLogin: (() => void) | undefined;
  let refreshing: Promise<string> | undefined;

  function save() {
    writeFileSync(`${file}.new`, JSON.stringify(store), { mode: 0o600 });
    renameSync(`${file}.new`, file);
  }
  const active = () => store.accounts.find(({ tokens }) => tokens);

  async function post(path: string, fields: Record<string, string>): Promise<any> {
    const response = await fetch(`${auth}/api/accounts/oauth/${path}`, { method: 'POST', body: new URLSearchParams(fields), redirect: 'error', signal: AbortSignal.timeout(20_000) });
    const body: any = await response.json().catch(() => null);
    if (!response.ok) throw new Refusal(502, codeOf(body) ?? 'chatgpt_failed');
    return body;
  }

  /** Null without the permission to use the plan. */
  function tokensOf({ access_token: access, refresh_token: refresh, expires_in, scope }: any): Tokens | null {
    if (scope !== undefined && !String(scope).split(' ').includes(PLAN)) return null;
    if (!access || !refresh || !(expires_in > 0)) throw new Refusal(502, 'chatgpt_failed');
    return { access, refresh, expiresAt: Date.now() + expires_in * 1000 };
  }

  /** Opens an address on this machine for the way back, and returns where the browser signs in. */
  async function begin(id?: string): Promise<string> {
    if (active()) throw new Refusal(409, 'chatgpt_signed_in', 'Sign out first.');
    // A registration whose sign-in was not finished is used again instead of adding one more.
    const account = store.accounts.find((known) => id ? known.id === id : !known.subject);
    if (id && !account) throw new Refusal(404, 'chatgpt_no_account');
    closeLogin?.();
    problem = undefined;
    if (!existsSync(file)) save();
    const [state, nonce, verifier] = [random(), random(), random()];
    let isUsed = false;
    const server = createServer((request, response) => {
      const url = new URL(request.url!, redirect);
      const query = Object.fromEntries(url.searchParams);
      if (request.method !== 'GET' || request.headers.host !== new URL(redirect).host || url.pathname !== '/auth/callback' || query.state !== state || isUsed) return void response.writeHead(404).end();
      isUsed = true;
      void finish(account, query, { nonce, verifier, redirect }).catch((error) => {
        problem ??= 'failed';
        print(`[ChatGPT] 登录没有完成：${error instanceof Refusal ? error.code : error.name}`);
      }).then(() => {
        response.writeHead(302, { location: `${web}/settings?section=connection#chatgpt`, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', connection: 'close' }).end();
        close();
      });
    });
    await new Promise<void>((resolve, reject) => { server.once('error', reject).listen(0, '127.0.0.1', resolve); });
    const redirect = `http://127.0.0.1:${(server.address() as AddressInfo).port}/auth/callback`;
    const late = setTimeout(() => close(), 15 * 60_000).unref();
    const close = () => { clearTimeout(late); server.close(); };
    server.unref();
    closeLogin = close;
    return `${auth}/api/accounts/authorize?${new URLSearchParams({
      ...(account ? { client_id: account.id } : { client_id: 'dynamic_agent_client', agent_name_hint: 'Anify' }),
      ...(account?.email && { login_hint: account.email }),
      ...(account?.declined && { prompt: 'consent' }),
      ext_agent_host_id: store.host, response_type: 'code', redirect_uri: redirect, scope: SCOPE, resource: RESOURCE, state, nonce,
      code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    })}`;
  }

  async function finish(known: Account | undefined, query: Record<string, string>, { nonce, verifier, redirect }: { nonce: string; verifier: string; redirect: string }) {
    if (query.iss && query.iss !== auth) throw new Refusal(502, 'wrong_issuer');
    if (query.error) {
      if (query.error !== 'access_denied') throw new Refusal(502, 'authorization_failed');
      problem = 'declined';
      if (known) { known.declined = true; save(); }
      return;
    }
    const id = query.client_id ?? known?.id;
    if (!query.code || !id || id === 'dynamic_agent_client' || (known && id !== known.id)) throw new Refusal(502, 'registration_incomplete');
    const account = known ?? { id };
    // Before the exchange, because a code that fails does not undo the registration.
    if (!known) { store.accounts.push(account); save(); }
    const answer = await post('token', { grant_type: 'authorization_code', client_id: id, code: query.code, code_verifier: verifier, redirect_uri: redirect, resource: RESOURCE });
    const { payload } = await jwtVerify(answer.id_token, keys, { issuer: auth, audience: id, algorithms: ['RS256'], requiredClaims: ['sub', 'exp'] });
    if (payload.nonce !== nonce) throw new Refusal(502, 'wrong_nonce');
    if (account.subject && account.subject !== payload.sub) { problem = 'other_account'; return; }
    const tokens = tokensOf({ ...answer, scope: answer.scope ?? '' });
    if (!tokens) problem = 'declined';
    // A sign-in that was begun in another window may have been faster.
    for (const other of store.accounts) delete other.tokens;
    Object.assign(account, { subject: payload.sub, email: payload.email, declined: !tokens, tokens: tokens ?? undefined });
    store.accounts = [...store.accounts.filter((other) => other !== account), account];
    save();
  }

  async function refresh(account: Account): Promise<string> {
    let tokens: Tokens | null = null;
    try {
      tokens = tokensOf(await post('token', { grant_type: 'refresh_token', client_id: account.id, refresh_token: account.tokens!.refresh, resource: RESOURCE }));
    } catch (error) {
      if (!(error instanceof Refusal && SPENT.includes(error.code))) throw error;
    }
    account.tokens = tokens ?? undefined;
    save();
    if (tokens) return tokens.access;
    problem = 'expired';
    throw signedOut();
  }

  /** Every refresh token works once, so requests that come together share one refresh. */
  async function access(isRefused = false): Promise<string> {
    const account = active();
    if (!account) throw signedOut();
    if (!refreshing && !isRefused && account.tokens!.expiresAt - 60_000 > Date.now()) return account.tokens!.access;
    return refreshing ??= refresh(account).finally(() => { refreshing = undefined; });
  }

  async function logout() {
    await refreshing?.catch(() => undefined);
    const account = active();
    if (!account) return;
    const { refresh: token } = account.tokens!;
    delete account.tokens;
    problem = undefined;
    save();
    await post('revoke', { token, token_type_hint: 'refresh_token', client_id: account.id }).catch(() => { problem = 'not_revoked'; });
  }

  /** Sends a request to OpenAI. The answer is a good one. */
  async function ask(path: string, init: RequestInit): Promise<Response> {
    const token = await access();
    const response = await fetch(api + path, { ...init, redirect: 'error', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' } });
    if (response.ok) return response;
    const body: any = await response.json().catch(() => null);
    // The player may have removed Anify in ChatGPT, and only a refresh tells. The request is not sent again.
    if (response.status === 401) await access(true);
    const code = codeOf(body) ?? (response.status === 403 ? 'chatgpt_refused' : 'chatgpt_failed');
    print(`[ChatGPT] ${response.status} ${code} ${response.headers.get('x-request-id') ?? ''}`);
    throw new Refusal(response.status, code, body?.error?.message ?? body?.detail ?? code);
  }

  /** What the page sends has the form for an ordinary key. */
  const adapted = ({ input, tools, ...body }: any) => ({
    ...body, store: false, stream: true,
    input: input.map((item: any) => item.type === 'function_call' ? { ...item, namespace: NAMESPACE } : item.role === 'system' ? { ...item, role: 'developer' } : item),
    ...(tools?.length && { tools: [{ type: 'namespace', name: NAMESPACE, description: 'The tools of Anify.', tools }] }),
  });

  /** Breaks off when the reply does, which the page could otherwise take for a whole one. */
  function untilEnd(stream: ReadableStream<Uint8Array>) {
    const decoder = new TextDecoder();
    let last = '';
    let isWhole = false;
    return stream.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        last += decoder.decode(chunk, { stream: true });
        isWhole ||= END.test(last);
        last = last.slice(-60);
        controller.enqueue(chunk);
      },
      flush() { if (!isWhole) throw new Error('The reply broke off.'); },
    }));
  }

  async function respond(request: Request): Promise<Response> {
    // Any website may send requests to this machine from the browser of the developer, also under a name of its own that leads here.
    const origin = request.headers.get('origin');
    if (request.headers.get('host') !== new URL(web).host || (origin ? origin !== web : request.method !== 'GET') || (request.headers.get('sec-fetch-site') ?? 'same-origin') !== 'same-origin') {
      throw new Refusal(403, 'origin_not_allowed', `Only pages of ${web} may use this address.`);
    }
    switch (`${request.method} ${new URL(request.url).pathname.slice(PATH.length)}`) {
      case 'GET /account':
        return Response.json({
          email: active()?.email ?? null, problem,
          accounts: store.accounts.filter(({ subject }) => subject).map(({ id, email }) => ({ id, email })),
        });
      case 'POST /login':
        return Response.json({ url: await begin((await request.json() as { account?: string }).account) });
      case 'POST /logout':
        await logout();
        return Response.json({});
      case 'GET /v1/models': {
        const { models } = await (await ask('/models', { signal: request.signal })).json() as { models: { slug: string; display_name: string; visibility: string }[] };
        return Response.json({ data: models.filter(({ visibility }) => visibility === 'list').map(({ slug, display_name }) => ({ id: slug, display_name })) });
      }
      case 'POST /v1/responses': {
        const { body } = await ask('/responses', { method: 'POST', body: JSON.stringify(adapted(await request.json())), signal: request.signal });
        return new Response(untilEnd(body!), { headers: { 'content-type': 'text/event-stream' } });
      }
      default:
        throw new Refusal(404, 'not_found');
    }
  }

  return async (request: Request): Promise<Response> => {
    const response = await respond(request).catch((error) => {
      // An error of the network can name the address and what was sent, so only a refusal keeps its words.
      const { status, code, message } = error instanceof Refusal ? error : new Refusal(502, 'chatgpt_failed', 'ChatGPT could not be asked.');
      return Response.json({ error: { type: code, code, message } }, { status });
    });
    response.headers.set('cache-control', 'no-store');
    return response;
  };
}
