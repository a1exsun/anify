// One address in front of the Workers: /engine, /shell and /studio lead to them, /__local controls this set of data,
// and everything else belongs to the login emulator, which cannot live under a path.

import { createServer, request as send, type IncomingMessage, type RequestListener, type ServerResponse } from 'node:http';

export type Backend = {
  /** Where each Worker listens. */
  workers: Record<string, URL>;
  auth(request: IncomingMessage, response: ServerResponse): void;
};

export function createGateway(sign: (authorization: string) => Promise<string>, account: { email: string; password: string }) {
  let backend: Backend | null = null;

  const json = (response: ServerResponse, status: number, body: unknown) =>
    void response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(body));

  async function forward(request: IncomingMessage, response: ServerResponse, worker: string, path: string) {
    const target = backend?.workers[worker];
    if (!target) return json(response, 503, { error: `${worker} is not running here.` });
    const { authorization } = request.headers;
    const upstream = send(target, {
      method: request.method, path,
      headers: { ...request.headers, ...(authorization && { authorization: await sign(authorization) }) },
    }, (answer) => {
      response.writeHead(answer.statusCode!, answer.rawHeaders);
      answer.pipe(response);
      answer.once('error', () => response.destroy());
    });
    upstream.once('error', () => { if (response.headersSent) response.destroy(); else json(response, 502, { error: `${worker} did not answer.` }); });
    response.once('close', () => upstream.destroy());
    request.pipe(upstream);
  }

  const listen = (origin: string, listener: RequestListener) => new Promise<() => void>((resolve, reject) => {
    const server = createServer(listener).once('error', reject);
    server.listen(Number(new URL(origin).port), 'localhost', () => resolve(() => { server.close(); server.closeAllConnections(); }));
  });

  return {
    /** Null while the Workers restart. */
    connect(next: Backend | null) { backend = next; },
    listen: (origin: string) => listen(origin, (request, response) => {
      const [, worker, path] = /^\/(engine|shell|studio)(\/.*)$/.exec(request.url!) ?? [];
      if (worker) return void forward(request, response, worker, path!);
      if (request.url === '/__local/account') return json(response, 200, { email: account.email, password: account.password });
      if (request.url!.startsWith('/__local/')) return json(response, 404, { error: 'Not found' });
      if (!backend) return json(response, 503, { error: 'Restarting.' });
      backend.auth(request, response);
    }),
    /** A Worker with an address of its own. Its requests carry tokens too. */
    listenFor: (worker: string, origin: string) => listen(origin, (request, response) => void forward(request, response, worker, request.url!)),
  };
}
