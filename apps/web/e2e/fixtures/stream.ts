import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from '@playwright/test';

type StreamEvent = [type: string, data: object];

/** A question to the model of the player is not replayed, so it has no ID. */
const frame = (id: number, [event, data]: StreamEvent) => `${event === 'model.asked' ? '' : `id: ${id}\n`}event: ${event}\ndata: ${JSON.stringify({ version: 1, runId: 'e2e-run', messageId: 'e2e-message', ...data })}\n\n`;

/** The answer of Shell to a reader of a run, all at once. */
export const sse = (...events: StreamEvent[]) => ({ contentType: 'text/event-stream', body: events.map((event, index) => frame(index + 1, event)).join('') });

/** Serves the events of the run over a real connection, so that `script` decides when each one leaves. It runs once per connection. */
export async function streamRun(page: Page, script: (send: (...event: StreamEvent) => void, lastEventId?: string) => Promise<void>): Promise<void> {
  let id = 0;
  const server = createServer(async (request, response: ServerResponse) => {
    const headers = { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (request.method === 'OPTIONS') return void response.writeHead(204, headers).end();
    response.writeHead(200, headers);
    await script((...event) => response.write(frame(++id, event)), request.headers['last-event-id'] as string | undefined);
    response.end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  page.once('close', () => { server.close(); server.closeAllConnections(); });
  await page.route('**/api/codex/v1/runs/e2e-run/events', (route) => route.continue({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/events` }));
}
