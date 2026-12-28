import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test as base, expect } from '@playwright/test';

import { createPlayer, type Player } from './player.ts';

const FIRST_PORT = Number(process.env.ANIFY_LOCAL_TEST_PORT ?? 6200);
export const ACCOUNT = ['player@anify.test', 'anify-local'] as const;

/** Every worker of Playwright has a start of its own, with its own ports and data. The states are made once for all of them. */
export const test = base.extend<{ untrusted: string[]; player: Player; go: (state: string) => Promise<void> }, { origin: string }>({
  origin: [async ({}, use, { parallelIndex }) => {
    const port = String(FIRST_PORT + parallelIndex * 5);
    const program = (name: string) => fileURLToPath(new URL(`../../../../tools/local/${name}`, import.meta.url));
    // Nobody signs in to the real ChatGPT here, and a reset keeps the sign-in of an earlier run.
    const openai = spawn(process.execPath, [program('fake-openai.ts')], { stdio: ['ignore', 'pipe', 'inherit'] });
    const [openaiOrigin] = await once(openai.stdout, 'data');
    rmSync(new URL(`../../../../.local/${port}/chatgpt.json`, import.meta.url), { force: true });
    const local = spawn(process.execPath, [program('main.ts'), '--port', port, '--reset'], {
      stdio: ['ignore', 'pipe', 'pipe'],
      // Always the stand-in page, whose buttons the tests press, also beside a web package that was built here.
      env: { ...process.env, ANIFY_LOCAL_OPENAI: String(openaiOrigin).trim(), ANIFY_LOCAL_SCENE: program('scene') },
    });
    let output = '';
    for (const stream of [local.stdout, local.stderr]) stream.on('data', (chunk) => { output += chunk; });
    // Says why a request failed on its way, such as an error of the proxy of Vite.
    local.stderr.pipe(process.stderr);
    while (!output.includes('Ctrl+C')) {
      if (local.exitCode !== null) throw new Error(output);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    await use(`http://localhost:${port}`);
    local.kill('SIGINT');
    if (local.exitCode === null) await once(local, 'exit');
    openai.kill();
  }, { scope: 'worker', timeout: 60_000 }],

  baseURL: ({ origin }, use) => use(origin),

  /** Requests that left this machine or asked for more than a fixed reply. Whatever is in here fails the test. */
  untrusted: async ({}, use) => {
    const untrusted: string[] = [];
    await use(untrusted);
    expect(untrusted, 'requests that this test may not send').toEqual([]);
  },

  page: async ({ page, origin, untrusted }, use, testInfo) => {
    const noteOutside = (address: string) => {
      const { protocol, hostname, host } = new URL(address);
      if (/^(http|ws)s?:$/.test(protocol) && !['localhost', '127.0.0.1'].includes(hostname)) untrusted.push(`outside: ${host}`);
    };
    page.context().on('request', (request) => {
      noteOutside(request.url());
      if (request.method() !== 'POST' || !new URL(request.url()).pathname.endsWith('/v1/runs')) return;
      const run = request.postDataJSON();
      // The own AI of the player is the fixed one of the local start: any other address counts as outside.
      if (run?.debug !== true && run?.ownModel !== true) untrusted.push(`no fixed reply: ${run?.input}`);
    });
    page.on('websocket', (socket) => noteOutside(socket.url()));

    await use(page);

    if (testInfo.status !== testInfo.expectedStatus || untrusted.length > 0) {
      const read = async (what: string) => (await fetch(`${origin}/__local/${what}`)).json();
      const { current } = await read('states');
      const { events } = await read('events?after=0');
      const lines = events.slice(-20).map((event: Record<string, unknown>) => [event.at, event.ok ? 'ok' : 'FAILED', event.kind, event.name, event.detail].join(' '));
      await testInfo.attach('state and last events', { body: [`State: ${current}`, `Page: ${page.url()}`, ...lines].join('\n'), contentType: 'text/plain' });
      await page.screenshot({ path: testInfo.outputPath('failure.png') });
    }
  },

  player: ({ page }, use) => use(createPlayer(page)),

  /** Opens the page of a state as the signed-in test account, in a browser that has never been here. */
  go: ({ page }, use) => use(async (state) => {
    // The first test that asks for a state may wait until it is made.
    const opened = await page.goto(`/__local/go/${state}`, { timeout: 150_000 });
    if (!opened!.ok()) throw new Error(`No state ${state}: ${await opened!.text()}`);
    await page.waitForURL((url) => !url.searchParams.has('__state'));
  }),
});

export { expect };
