// One address in front of the Workers: /engine, /shell and /studio lead to them, /__local controls this set of data,
// and everything else belongs to the login emulator, which cannot live under a path.

import { createServer, request as send, type IncomingMessage, type RequestListener, type ServerResponse } from 'node:http';
import { Readable, type Duplex } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fakeModel } from './models.ts';

export type Backend = {
  /** Where each Worker listens. */
  workers: Record<string, URL>;
  auth(request: IncomingMessage, response: ServerResponse): void;
  /** Merges a pull request with a room, or takes a room out of the repository again. */
  changeModules(action: string, name: string): Promise<boolean>;
};

/** What the page of a developer shows: each tool call of Codex, each started run and everything that failed. */
type LocalEvent = { n: number; at: string; kind: 'tool' | 'run' | 'error'; name: string; ms: number; ok: boolean; detail: string };
type Model = (request: Request) => Promise<Response>;
const KEPT_EVENTS = 500;
const WORKER_PATH = /^\/(engine|shell|studio)(\/.*)$/;

const keep = (stream: IncomingMessage) => {
  const chunks: Buffer[] = [];
  let size = 0;
  stream.on('data', (chunk: Buffer) => { if ((size += chunk.length) < 2_000_000) chunks.push(chunk); });
  return () => Buffer.concat(chunks).toString();
};
const parse = (text: string): any => { try { return JSON.parse(text); } catch { return null; } };

/** Reads one finished exchange. Tokens are in headers, which never get here. */
export function describeExchange(method: string, worker: string, path: string, status: number, sent: string, received: string): Array<Pick<LocalEvent, 'kind' | 'name' | 'ok' | 'detail'>> {
  const body = parse(sent);
  if (worker === 'engine' && path === '/mcp' && body?.method === 'tools/call') {
    const answer = parse(received);
    const ok = status < 400 && !answer?.error && !answer?.result?.isError;
    const reason = answer?.error?.message ?? answer?.result?.content?.[0]?.text ?? received;
    return [{ kind: 'tool', name: String(body.params?.name), ok, detail: ok ? JSON.stringify(body.params?.arguments ?? {}) : reason }];
  }
  // The music is not in this repository, and a refusal on every page would hide the others.
  if (status === 404 && path.startsWith('/r2/web/v1/music/')) return [];
  if (status >= 400) return [{ kind: 'error', name: `${method} /${worker}${path}`, ok: false, detail: `${status} ${received}` }];
  if (worker !== 'shell') return [];
  if (method === 'POST' && path === '/v1/runs') return [{ kind: 'run', name: [...(body?.gm ? ['gm'] : []), ...(body?.characters ?? [])].join(' '), ok: true, detail: String(body?.input) }];
  const [, failure] = /^event: run\.failed\ndata: (.*)$/mu.exec(received) ?? [];
  return failure ? [{ kind: 'error', name: 'run.failed', ok: false, detail: String(parse(failure)?.error ?? failure) }] : [];
}

export function createGateway(sign: (authorization: string) => Promise<string>, account: { email: string; password: string }) {
  let backend: Backend | null = null;
  let states: RequestListener | null = null;
  let chatgpt: Model | null = null;
  const events: LocalEvent[] = [];
  let count = 0;

  const json = (response: ServerResponse, status: number, body: unknown) =>
    void response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(body));

  async function forward(request: IncomingMessage, response: ServerResponse, worker: string, path: string) {
    const target = backend?.workers[worker];
    if (!target) return json(response, 503, { error: `${worker} is not running here.` });
    const { authorization } = request.headers;
    const started = performance.now();
    const at = new Date().toISOString();
    const upstream = send(target, {
      method: request.method, path,
      headers: { ...request.headers, ...(authorization && { authorization: await sign(authorization) }) },
    }, (answer) => {
      response.writeHead(answer.statusCode!, answer.rawHeaders);
      const received = /json|event-stream|text\/plain/u.test(answer.headers['content-type'] ?? '') ? keep(answer) : () => '';
      answer.pipe(response);
      answer.once('error', () => response.destroy());
      answer.once('close', () => {
        for (const event of describeExchange(request.method!, worker, path.split('?')[0]!, answer.statusCode!, sent(), received())) {
          events.push({ n: count += 1, at, ms: Math.round(performance.now() - started), ...event, detail: event.detail.slice(0, 500) });
        }
        events.splice(0, events.length - KEPT_EVENTS);
      });
    });
    upstream.once('error', () => { if (response.headersSent) response.destroy(); else json(response, 502, { error: `${worker} did not answer.` }); });
    response.once('close', () => upstream.destroy());
    // Only from here on, because reading starts the stream.
    const sent = keep(request);
    request.pipe(upstream);
  }

  /** A model for the creation page. */
  async function serveModel(answerTo: Model, request: IncomingMessage, response: ServerResponse) {
    const gone = new AbortController();
    response.once('close', () => gone.abort());
    try {
      const answer = await answerTo(new Request(new URL(request.url!, 'http://localhost'), {
        method: request.method, headers: request.headers as Record<string, string>, signal: gone.signal,
        ...(request.method === 'POST' && { body: Readable.toWeb(request) as ReadableStream, duplex: 'half' }),
      } as RequestInit));
      response.writeHead(answer.status, Object.fromEntries(answer.headers));
      if (answer.body) await pipeline(Readable.fromWeb(answer.body as any), response);
      else response.end();
    } catch {
      // The page has left, or the reply is one that breaks off.
      response.destroy();
    }
  }

  /** A WebSocket: the page of a room draft. */
  function connectSocket(request: IncomingMessage, socket: Duplex) {
    socket.on('error', () => socket.destroy());
    const [, worker, path] = WORKER_PATH.exec(request.url!) ?? [];
    const target = backend?.workers[worker!];
    if (!target) return socket.destroy();
    const upstream = send(target, { path, headers: request.headers });
    upstream.once('error', () => socket.destroy());
    // Without an upgrade the Worker has refused.
    upstream.once('response', (answer) => { answer.resume(); socket.end(`HTTP/1.1 ${answer.statusCode} ${answer.statusMessage}\r\nConnection: close\r\n\r\n`); });
    upstream.once('upgrade', (answer, other, head) => {
      const headers = Object.entries(answer.headers).map(([name, value]) => `${name}: ${value}\r\n`).join('');
      socket.write(`HTTP/1.1 101 Switching Protocols\r\n${headers}\r\n`);
      socket.write(head);
      other.on('error', () => socket.destroy()).once('close', () => socket.destroy());
      socket.once('close', () => other.destroy());
      other.pipe(socket).pipe(other);
    });
    upstream.end();
  }

  const listen = (origin: string, listener: RequestListener) => new Promise<() => void>((resolve, reject) => {
    const server = createServer(listener).on('upgrade', connectSocket).once('error', reject);
    server.listen(Number(new URL(origin).port), 'localhost', () => resolve(() => { server.close(); server.closeAllConnections(); }));
  });

  return {
    /** Null while the Workers restart. */
    connect(next: Backend | null) { backend = next; },
    /** Answers /__local/states and /__local/go. */
    serveStates(listener: RequestListener) { states = listener; },
    /** Answers /__local/chatgpt. */
    serveChatGPT(model: Model) { chatgpt = model; },
    listen: (origin: string) => listen(origin, (request, response) => {
      const [, worker, path] = WORKER_PATH.exec(request.url!) ?? [];
      if (worker) return void forward(request, response, worker, path!);
      if (request.url === '/__local/account') return json(response, 200, { email: account.email, password: account.password });
      if (states && /^\/__local\/(states|go)\b/.test(request.url!)) return states(request, response);
      if (request.url!.startsWith('/__local/models/')) return void serveModel(fakeModel, request, response);
      if (chatgpt && request.url!.startsWith('/__local/chatgpt/')) return void serveModel(chatgpt, request, response);
      if (request.url!.startsWith('/__local/events')) {
        const after = Number(new URL(request.url!, origin).searchParams.get('after') ?? 0);
        return json(response, 200, { next: count, events: events.filter(({ n }) => n > after) });
      }
      const [, action, name] = /^\/__local\/(merge|revert)\/([a-z0-9-]+)$/.exec(request.url!) ?? [];
      if (action && backend) return void backend.changeModules(action, name!).then((done) => json(response, done ? 200 : 404, { done }), (error) => json(response, 500, { error: String(error) }));
      if (request.url!.startsWith('/__local/')) return json(response, 404, { error: 'Not found' });
      if (!backend) return json(response, 503, { error: 'Restarting.' });
      backend.auth(request, response);
    }),
    /** A Worker with an address of its own. Its requests carry tokens too. */
    listenFor: (worker: string, origin: string) => listen(origin, (request, response) => void forward(request, response, worker, request.url!)),
  };
}
