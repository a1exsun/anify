import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, webkit, type Page } from '@playwright/test';

/** Calls a tool of Studio and gives its texts and photos, as the AI of a user gets them. */
export type Call = (name: string, args: object) => Promise<{ isError: boolean; content: { type: string; text: string; data: string }[] }>;

/** The link of a draft holds the key that changes it, and Playwright and Studio write links into errors. The log of a run is public. */
export async function withoutKeys<Result>(task: () => Promise<Result>): Promise<Result> {
  try {
    return await task();
  } catch (error) {
    throw new Error(String((error as Error).stack ?? error).replace(/(?<![\w-])[\w-]{43}(?![\w-])/g, '***'));
  }
}

/** Signs a program in at the public address of the tools, as the AI of a user does. The page has to be signed in. */
export async function connectStudio(page: Page, web: string): Promise<Call> {
  const redirect_uri = 'http://127.0.0.1:19433/callback';
  const resource = `${web}/studio/mcp`;
  const verifier = randomBytes(32).toString('base64url');
  const answered = async (response: Response) => {
    if (!response.ok) throw new Error(`${new URL(response.url).pathname} answered ${response.status}`);
    return response.json();
  };
  const { client_id } = await answered(await fetch(`${web}/oauth/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_name: 'Acceptance', redirect_uris: [redirect_uri], token_endpoint_auth_method: 'none' }),
  }));
  // Nothing listens there, so the browser answers itself.
  await page.route(`${redirect_uri}?**`, (route) => route.fulfill({ body: '' }));
  await page.goto(`${web}/authorize?${new URLSearchParams({
    response_type: 'code', client_id, redirect_uri, resource, scope: 'anify:adventure', state: 'acceptance',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
  })}`);
  await page.getByRole('button', { name: '允许', exact: true }).click();
  await page.waitForURL((url) => url.pathname === '/callback');
  const code = new URL(page.url()).searchParams.get('code')!;
  const { access_token } = await answered(await fetch(`${web}/token`, {
    method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', client_id, code, redirect_uri, resource, code_verifier: verifier }),
  }));
  return async (name, args) => (await answered(await fetch(resource, {
    method: 'POST', headers: { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  }))).result;
}

const NAME = '上线检查';
const LOOK = 'look({ from: [2.6, 2.5, 3.6], to: [0, 0.7, -0.6], cover: true })';
const BUILD = `
scene.clear()
const add = (name, geometry, color, ...at) => {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color }))
  mesh.name = name
  mesh.position.set(...at)
  scene.add(mesh)
}
add('floor', new THREE.BoxGeometry(4, 0.1, 4), '#e8c9a8', 0, -0.05, 0)
add('ceiling', new THREE.BoxGeometry(4, 0.1, 4), '#ffffff', 0, 2.85, 0)
add('wall back', new THREE.BoxGeometry(4, 2.8, 0.1), '#f7c6d4', 0, 1.4, -2)
add('wall front', new THREE.BoxGeometry(4, 2.8, 0.1), '#f7c6d4', 0, 1.4, 2)
add('wall left', new THREE.BoxGeometry(0.1, 2.8, 4), '#f7c6d4', -2, 1.4, 0)
add('wall right', new THREE.BoxGeometry(0.1, 2.8, 4), '#f7c6d4', 2, 1.4, 0)
add('bed', new RoundedBoxGeometry(1.5, 0.5, 2, 4, 0.1), '#c86b8e', -1, 0.25, -0.9)
const lamp = new THREE.PointLight('#ffd9b0', 6)
lamp.name = 'lamp'
lamp.position.y = 2
scene.add(lamp)
Object.assign(room, { id: 'check-room', author: 'Anify', name: { zh: '${NAME}', en: 'Check room' }, description: { zh: '上线检查用的小房间。', en: 'A small room that checks a release.' } })
room.spawn.position = [1.2, 0, 1.2]
${LOOK}`;

/** Begins a draft and gives its ID, which only lets players try it out, and the link that changes it. */
export async function beginRoom(call: Call): Promise<{ draft: string; link: string }> {
  const { isError, content: [{ text }] } = await call('open', { kind: 'room', place: { type: 'apartment', building: 'first', unit: 101 } });
  if (isError) throw new Error(text);
  return JSON.parse(text);
}

/** Deletes every draft of this check, as the page for creating does, and `own` even when the AI had not named it yet. */
export async function deleteRooms(page: Page, web: string, own?: string): Promise<void> {
  const url = `${web}/api/studio/drafts`;
  const listing = page.waitForRequest(url);
  await page.goto(`${web}/create`);
  // Not with the requests of Playwright, which write the token into their errors.
  const headers = { Authorization: (await (await listing).allHeaders()).authorization! };
  const answer = await fetch(url, { headers });
  if (!answer.ok) throw new Error(`The list of drafts answered ${answer.status}`);
  const { drafts } = await answer.json() as { drafts: { id: string; name: string }[] };
  for (const { id } of drafts.filter(({ id, name }) => id === own || name === NAME)) {
    const { ok, status } = await fetch(`${url}/${id}`, { method: 'DELETE', headers });
    if (!ok) throw new Error(`Deleting a draft answered ${status}`);
  }
}

/** Builds the room on the page that a phone has open, and changes it. */
export async function buildRoom(call: Call, { draft, link }: { draft: string; link: string }): Promise<void> {
  // The settings of the runner are for the browser of the player.
  const browser = await webkit.launch({ channel: undefined, headless: true, args: [] });
  try {
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'zh-CN' });
    await phone.goto(link);
    const status = phone.getByRole('status');
    await expect(status).toHaveText('已连接，等 AI 动手');
    const run = async (code: string) => {
      const { isError, content: [{ text }, ...photos] } = await call('run', { draft, code });
      if (isError) throw new Error(text);
      expect(JSON.parse(text)).toMatchObject({ issues: [] });
      expect(JSON.parse(text).error).toBeUndefined();
      expect(photos.map(({ type, data }) => [type, Buffer.from(data, 'base64').subarray(0, 2).toString('hex')])).toEqual([['image', 'ffd8']]);
      await expect(status).toHaveText('已更新');
      return { photo: photos[0].data, shown: (await phone.screenshot()).toString('base64') };
    };
    const built = await run(BUILD);
    const changed = await run(`scene.getObjectByName('bed').material.color.set('#2040ff')\n${LOOK}`);
    expect(changed.photo === built.photo, 'the AI sees its change').toBe(false);
    expect(changed.shown === built.shown, 'the phone shows the change').toBe(false);
  } finally {
    await browser.close();
  }
}

/** The way into the draft and its door, without the apartment: the small stand-in of the local start takes the place of the scene and shows what Web gives it. */
export async function expectDoor(page: Page, web: string, draft: string): Promise<void> {
  // Web asks the host of the scene for a session first.
  await page.route((url) => url.pathname === '/session', async (route) => {
    const scene = new URL(route.request().url()).origin;
    await page.route((url) => url.origin === scene && url.pathname !== '/session', (request) => {
      const headers = { 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'cross-origin' };
      return request.request().url().endsWith('/scene-hosts.json')
        ? request.fulfill({ headers, json: { origins: [web] } })
        : request.fulfill({ headers, contentType: 'text/html', body: readFileSync(new URL('../../../../tools/local/scene/index.html', import.meta.url)) });
    });
    await route.continue();
  });
  const model = page.waitForResponse((response) => response.url().endsWith(`/room/${draft}/room.glb`));
  await page.goto(`${web}/explore?room=${draft}`);
  const doors = page.frameLocator('[data-testid=explore-ue] iframe');
  expect((await model).ok(), 'the model of the draft').toBe(true);
  await expect(doors.getByRole('status')).toHaveText('在房间里');
  await doors.getByRole('button', { name: '回公寓' }).click();
  await expect(doors.getByRole('button', { name: `草稿：${NAME}`, exact: true })).toBeVisible();
  await page.goto(`${web}/settings`);
  await page.unrouteAll();
}
