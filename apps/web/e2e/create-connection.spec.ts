import { createHash } from 'node:crypto';

import { expect, test, type Page, type Request as PageRequest } from '@playwright/test';

import { fakeModel } from '../../../tools/local/models';
import { installGameApiMock } from './fixtures/gameApiMock';
import { installLocalGateway } from './fixtures/local';
import { storeLanguage } from './fixtures/page';
import { createBaseSave } from './fixtures/save';
import { expectNoHorizontalOverflow } from './mobile-layout-assertions';

const KEY = 'synthetic-key-for-tests-0001';
const shots = process.env.ANIFY_CONNECTION_SCREENSHOTS;

/** The fixed replies of the local start at the address of a service. */
async function serve(page: Page, origin: string, models?: object[]): Promise<void> {
  await page.route(`${origin}/**`, async (route) => {
    const request = route.request();
    if (models && request.method() === 'GET') return route.fulfill({ json: { data: models }, headers: { 'access-control-allow-origin': '*' } });
    const answer = await fakeModel(new Request(request.url(), { method: request.method(), headers: request.headers(), body: request.postData() }));
    try {
      await route.fulfill({ status: answer.status, headers: Object.fromEntries(answer.headers), body: Buffer.from(await answer.arrayBuffer()) });
    } catch {
      await route.abort();
    }
  });
}

async function openSettings(page: Page, language = 'en'): Promise<void> {
  await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town', language: language as 'en' }) });
  await storeLanguage(page, language);
  await page.goto('/settings');
  await page.getByRole('button', { name: language === 'en' ? 'Creation AI' : '创作 AI' }).click();
}

const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('anify-create-connection') ?? 'null'));
const testButton = (page: Page) => page.getByRole('button', { name: 'Test connection' });
const useButton = (page: Page) => page.getByRole('button', { name: 'Save and use' });

test('an own key reaches only the chosen service, and only in a header', async ({ page }) => {
  const requests: PageRequest[] = [];
  const said: string[] = [];
  page.on('request', (request) => requests.push(request));
  page.on('console', (message) => said.push(message.text()));
  await serve(page, 'https://api.anthropic.com', [
    { id: 'claude-sees', display_name: 'Claude Sees', capabilities: { image_input: { supported: true } } },
    { id: 'claude-blind', display_name: 'Claude Blind', capabilities: { image_input: { supported: false } } },
    { id: 'fail-401' }, { id: 'fail-402' }, { id: 'fail-404' }, { id: 'fail-429' }, { id: 'fail-500' },
  ]);
  await openSettings(page);
  await expect(page.getByText('No connection yet.')).toBeVisible();
  await expect(testButton(page)).toBeDisabled();

  await page.getByRole('combobox', { name: 'Service' }).selectOption('Claude');
  await expect(page.getByRole('link', { name: 'Get a key from Claude' })).toHaveAttribute('href', 'https://platform.claude.com/settings/keys');
  const key = page.getByLabel('Key', { exact: true });
  await expect(key).toHaveAttribute('type', 'password');
  await key.fill(`${KEY} 密钥`);
  await expect(page.getByRole('alert')).toContainText('does not belong');
  await key.fill(` ${KEY}\n`);

  const model = page.getByRole('combobox', { name: 'Model', exact: true });
  for (const [name, answer] of [
    ['fail-401', 'The key is wrong'], ['fail-402', 'not enough credit'], ['fail-404', 'no such model'], ['fail-429', 'too busy'], ['fail-500', 'failed at the service'],
  ]) {
    await model.selectOption(name);
    await testButton(page).click();
    await expect(page.getByText(answer)).toBeVisible();
  }
  await model.selectOption('claude-blind');
  await expect(page.getByText(/no such model|failed at the service/)).toHaveCount(0);
  await expect(page.getByText('Can not see pictures, so results are weaker', { exact: true })).toBeVisible();
  await model.selectOption('Claude Sees');
  await testButton(page).click();
  await expect(page.getByText('It works.')).toBeVisible();
  expect(await stored(page)).toBeNull();
  await useButton(page).click();
  await expect(page.getByText('In use: Claude · claude-sees')).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Creation AI' }).click();
  await expect(page.getByText('••••••••0001')).toBeVisible();
  await expect(page.getByRole('button', { name: 'In use' })).toBeDisabled();
  await expect(model).toHaveValue('claude-sees');
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('No connection yet.')).toBeVisible();
  expect(JSON.stringify(await stored(page))).not.toContain(KEY);

  const withKey = [];
  for (const request of requests) {
    expect(request.url() + (request.postData() ?? '')).not.toContain(KEY);
    if (JSON.stringify(await request.allHeaders()).includes(KEY)) withKey.push(new URL(request.url()).origin);
  }
  expect(new Set(withKey)).toEqual(new Set(['https://api.anthropic.com']));
  expect(said.join('\n')).not.toContain(KEY);
});

test('a service of the player is tried in all three formats, with the name of a model that no list has', async ({ page }) => {
  await serve(page, 'https://own.test');
  await openSettings(page);
  await page.getByRole('button', { name: 'Custom address' }).click();
  const address = page.getByLabel(/^Address/);
  await address.fill('http://own.test/v1');
  await expect(page.getByRole('alert')).toContainText('https://');
  await address.fill('https://own.test/v1/');
  await page.getByLabel(/^Key/).fill(KEY);
  const model = page.getByRole('combobox', { name: 'Model', exact: true });
  for (const format of ['OpenAI Chat Completions', 'OpenAI Responses', 'Anthropic Messages']) {
    await page.getByRole('combobox', { name: 'Format' }).selectOption(format);
    await page.getByRole('button', { name: 'Read the models' }).click();
    await model.selectOption('fail-cut');
    await testButton(page).click();
    await expect(page.getByText(/broke off|can not be reached/), format).toBeVisible();
    await model.selectOption('fixed-reply');
    await testButton(page).click();
    await expect(page.getByText('It works.'), format).toBeVisible();
  }
  await model.selectOption('Not listed, enter it myself');
  await page.getByLabel('Name of the model').fill('own-model');
  await page.getByRole('button', { name: /Toggle Can look at pictures/ }).click();
  await useButton(page).click();
  await expect(page.getByText('In use: own.test · own-model')).toBeVisible();
  expect((await stored(page)).custom).toEqual({ format: 'messages', baseUrl: 'https://own.test/v1', key: KEY, model: 'own-model', vision: false });
});

test('no key goes to a custom address before the player asks, and the saved one never goes to another host', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => { if (JSON.stringify(request.headers()).includes(KEY)) asked.push(request.url()); });
  await serve(page, 'https://own.test');
  await page.route('https://own.te/**', (route) => route.abort());
  await openSettings(page);
  await page.getByRole('button', { name: 'Custom address' }).click();
  const address = page.getByLabel(/^Address/);
  await page.getByLabel(/^Key/).fill(KEY);
  // An address that is typed only so far may belong to somebody else.
  await address.fill('https://own.te');
  await page.waitForTimeout(1200);
  await address.fill('https://own.test/v1');
  await page.waitForTimeout(1200);
  expect(asked).toEqual([]);
  await page.getByRole('button', { name: 'Read the models' }).click();
  await page.getByRole('combobox', { name: 'Model', exact: true }).selectOption('fixed-reply');
  expect(asked).toEqual(['https://own.test/v1/models']);
  await useButton(page).click();
  await expect(page.getByText('••••••••0001')).toBeVisible();

  await address.fill('https://own.te');
  await expect(page.getByText('••••••••0001')).toBeHidden();
  await expect(page.getByLabel(/^Key/)).toHaveValue('');
  await testButton(page).click();
  await expect(page.getByText(/can not be reached/)).toBeVisible();
  expect(asked).toEqual(['https://own.test/v1/models']);
  // Another path of the same host may keep it.
  await address.fill('https://own.test/v2');
  await expect(page.getByText('••••••••0001')).toBeVisible();
  expect((await stored(page)).custom.key).toBe(KEY);
});

test('a service without a list takes a typed name', async ({ page }) => {
  await page.route('https://api.deepseek.com/**', (route) => route.abort());
  await openSettings(page);
  await page.getByRole('combobox', { name: 'Service' }).selectOption('DeepSeek');
  await page.getByLabel('Key', { exact: true }).fill(KEY);
  await expect(page.getByText(/list of models could not be read.*can not be reached/)).toBeVisible();
  await page.getByLabel(/^Name of the model/).fill('deepseek-chat');
  await expect(useButton(page)).toBeEnabled();
});

/** OpenRouter approves at once and comes back like the real one. */
async function serveOpenRouter(page: Page, answer: (state: string) => string) {
  const seen = { challenge: '', exchange: null as { code: string; code_verifier: string } | null };
  await serve(page, 'https://openrouter.ai');
  await page.route('https://openrouter.ai/auth?**', (route) => {
    const query = new URL(route.request().url()).searchParams;
    seen.challenge = query.get('code_challenge')!;
    // A script instead of a 302, which Playwright can not answer in WebKit.
    return route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(query.get('callback_url') + answer(query.get('state')!))})</script>` });
  });
  await page.route('https://openrouter.ai/api/v1/auth/keys', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
    seen.exchange = route.request().postDataJSON();
    return route.fulfill({ json: { key: KEY }, headers: { 'access-control-allow-origin': '*' } });
  });
  return seen;
}

async function signInWithOpenRouter(page: Page): Promise<void> {
  await openSettings(page);
  await page.getByRole('button', { name: 'OpenRouter sign-in' }).click();
  const back = page.waitForRequest((request) => request.isNavigationRequest() && new URL(request.url()).pathname === '/settings');
  await page.getByRole('button', { name: 'Sign in with OpenRouter' }).click();
  await back;
}

test('a sign-in with OpenRouter comes back to the settings with a key and leaves no code behind', async ({ page }) => {
  const seen = await serveOpenRouter(page, (state) => `?code=synthetic-code&state=${state}`);
  await signInWithOpenRouter(page);
  await expect(page.getByText('••••••••0001')).toBeInViewport();
  await expect(page).toHaveURL(/\/settings$/u);
  expect(await page.evaluate(() => sessionStorage.getItem('anify-openrouter-login'))).toBeNull();
  expect(seen.exchange!.code).toBe('synthetic-code');
  expect(createHash('sha256').update(seen.exchange!.code_verifier).digest('base64url')).toBe(seen.challenge);
  await expect(page.getByText('No connection yet.')).toBeVisible();
  await page.getByRole('combobox', { name: 'Model', exact: true }).selectOption('fixed-reply');
  await testButton(page).click();
  await expect(page.getByText('It works.')).toBeVisible();
  await useButton(page).click();
  await expect(page.getByText('In use: OpenRouter · fixed-reply')).toBeVisible();
});

test('beside the debug tools the whole window goes to OpenRouter, and the page in the frame gets the key', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await installLocalGateway(page);
  const seen = await serveOpenRouter(page, (state) => `?code=synthetic-code&state=${state}`);
  await installGameApiMock(page, { initialSave: createBaseSave({ currentAreaId: 'town', language: 'en' }) });
  await storeLanguage(page, 'en');
  await page.goto('/settings?section=connection');
  const app = page.frameLocator('iframe[name="anify-page"]');
  await app.getByRole('button', { name: 'OpenRouter sign-in' }).click();
  const left = page.waitForRequest('https://openrouter.ai/auth?**');
  await app.getByRole('button', { name: 'Sign in with OpenRouter' }).click();
  expect((await left).frame()).toBe(page.mainFrame());
  await expect(app.getByText('••••••••0001')).toBeInViewport();
  await expect(page.getByTestId('dev-panel')).toBeVisible();
  await expect(page).toHaveURL(/\/settings$/u);
  expect(seen.exchange!.code).toBe('synthetic-code');
});

for (const [name, answer, failed] of [['an answer to another sign-in', '?code=synthetic-code&state=other', 1], ['a refusal', '', 0]] as const) {
  test(`${name} of OpenRouter brings no key`, async ({ page }) => {
    const seen = await serveOpenRouter(page, () => answer);
    await signInWithOpenRouter(page);
    await expect(page.getByRole('button', { name: 'Sign in with OpenRouter' })).toBeEnabled();
    await expect(page.getByText('sign-in was not finished')).toHaveCount(failed);
    await expect(page).toHaveURL(/\/settings$/u);
    expect(seen.exchange).toBeNull();
    expect(await stored(page)).toBeNull();
  });
}

/** The local start, with a sign-in that comes back at once. */
async function serveChatGPT(page: Page, accounts: { id: string; email: string }[] = []) {
  const local = { state: { email: null as string | null, accounts } as { email: string | null; accounts: object[]; problem?: string }, logins: [] as object[], problem: undefined as string | undefined };
  await page.route('**/__local/chatgpt/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/__local/chatgpt', '');
    if (path === '/login') {
      local.logins.push(request.postDataJSON());
      return route.fulfill({ json: { url: 'https://auth.openai.com/api/accounts/authorize?state=synthetic' } });
    }
    if (path === '/logout') local.state = { email: null, accounts: [{ id: 'oaiapp_1', email: 'me@example.com' }] };
    if (path === '/account' || path === '/logout') return route.fulfill({ json: local.state });
    if (path === '/v1/models') return route.fulfill({ json: { data: [{ id: 'gpt-fixed', display_name: 'GPT Fixed' }, { id: 'fail-429', display_name: 'GPT Limit' }] } });
    if (request.postData()!.includes('fail-429')) return route.fulfill({ status: 429, json: { error: { code: 'subscription_sharing_usage_limit_exceeded', message: 'No.' } } });
    // The local start needs no key from the page.
    const answer = await fakeModel(new Request(request.url(), { method: 'POST', headers: { authorization: 'Bearer local' }, body: request.postData() }));
    return route.fulfill({ status: answer.status, headers: Object.fromEntries(answer.headers), body: Buffer.from(await answer.arrayBuffer()) });
  });
  await page.route('https://auth.openai.com/**', (route) => {
    local.state = local.problem ? { email: null, accounts, problem: local.problem } : { email: 'me@example.com', accounts: [{ id: 'oaiapp_1', email: 'me@example.com' }] };
    return route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(`${new URL(page.url()).origin}/settings?section=connection#chatgpt`)})</script>` });
  });
  return local;
}
const continueButton = (page: Page) => page.getByRole('button', { name: 'Continue with ChatGPT' });

test('in the local start a ChatGPT plan is used after a sign-in, with one welcome, its limits in words and a way out', async ({ page }) => {
  const local = await serveChatGPT(page);
  await openSettings(page);
  const kinds = page.getByRole('group', { name: 'Connect with' }).getByRole('button');
  await expect(kinds).toHaveText(['ChatGPT', 'Your own API key', 'OpenRouter sign-in', 'Custom address']);
  await kinds.first().click();
  await continueButton(page).click();
  await expect(page.getByText("You're using your ChatGPT plan")).toBeVisible();
  await page.getByRole('button', { name: 'Got it' }).click();
  await expect(page.getByText('me@example.com')).toBeVisible();
  expect(local.logins).toEqual([{}]);

  const model = page.getByRole('combobox', { name: 'Model', exact: true });
  await model.selectOption('GPT Limit');
  await testButton(page).click();
  await expect(page.getByText('A usage limit of ChatGPT is reached')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Manage usage' })).toHaveAttribute('href', 'https://chatgpt.com/settings/usage');
  await model.selectOption('GPT Fixed');
  await testButton(page).click();
  await expect(page.getByText('It works.')).toBeVisible();
  await useButton(page).click();
  await expect(page.getByText('In use: ChatGPT · gpt-fixed')).toBeVisible();
  await expect(page.getByText('A ChatGPT plan can not draw.')).toBeVisible();

  await page.reload();
  await expect(page.getByRole('button', { name: 'In use' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Got it' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByText('No connection yet.')).toBeVisible();
  // The account is known now, and another one can be chosen.
  const account = page.getByRole('combobox', { name: 'ChatGPT account' });
  await expect(account).toHaveValue('oaiapp_1');
  local.problem = 'declined';
  await continueButton(page).click();
  await expect(page.getByRole('alert')).toContainText('was not allowed to use your ChatGPT plan');
  expect(local.logins).toEqual([{}, { account: 'oaiapp_1' }]);
});

test('without the local start nobody is offered a ChatGPT plan', async ({ page }) => {
  await page.route('**/__local/chatgpt/**', (route) => route.fulfill({ status: 404, json: { error: 'Not found' } }));
  const asked = page.waitForResponse('**/__local/chatgpt/account');
  await openSettings(page);
  await asked;
  await expect(page.getByRole('group', { name: 'Connect with' }).getByRole('button')).toHaveText(['Your own API key', 'OpenRouter sign-in', 'Custom address']);
});

test('the keys of another account are gone once somebody else is signed in', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('anify-create-connection', JSON.stringify({ uid: 'somebody-else', using: 'openai', keys: { openai: { key: 'synthetic', model: 'm' } } })));
  await openSettings(page);
  await expect(page.getByText('No connection yet.')).toBeVisible();
  expect(await stored(page)).toBeNull();
});

test('who draws portraits is chosen among the connections that are already there', async ({ page }) => {
  await serve(page, 'https://openrouter.ai');
  await serve(page, 'https://own.test');
  await openSettings(page);
  await expect(page.getByText('There is no connection that can draw yet.')).toBeVisible();
  await page.getByRole('button', { name: 'OpenRouter sign-in' }).click();
  await page.getByLabel('Key', { exact: true }).fill(KEY);
  await page.getByRole('combobox', { name: 'Model', exact: true }).selectOption('fixed-reply');
  await useButton(page).click();
  // The key draws at once, and the player may choose another model.
  await expect(page.getByText('In use: OpenRouter · openai/gpt-image-2.6-flare')).toBeVisible();
  await page.getByRole('combobox', { name: 'Drawing model' }).selectOption('fixed-figure');
  await expect(page.getByText('In use: OpenRouter · fixed-figure')).toBeVisible();

  await page.getByRole('button', { name: 'Custom address' }).click();
  await page.getByLabel(/^Address/).fill('https://own.test/v1');
  await page.getByLabel(/^Key/).fill(KEY);
  await page.getByRole('button', { name: 'Read the models' }).click();
  await page.getByRole('combobox', { name: 'Model', exact: true }).selectOption('fixed-reply');
  await useButton(page).click();
  await expect(page.getByText('In use: OpenRouter · fixed-figure')).toBeVisible();
  await page.getByRole('button', { name: 'own.test' }).click();
  await expect(page.getByText('Choose who draws')).toBeVisible();
  await page.getByLabel('Drawing model').fill('own-image');
  await expect(page.getByText('In use: own.test · own-image')).toBeVisible();
  expect((await stored(page)).drawing).toEqual({ using: 'custom', model: 'own-image' });
});

for (const language of ['zh', 'en']) {
  for (const [width, height] of [[390, 844], [320, 568]] as const) {
    test(`the connection fits a phone ${width} pixels wide in ${language}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await serve(page, 'https://api.openai.com', [{ id: 'gpt-model', input_modalities: ['text'] }]);
      await openSettings(page, language);
      const kinds = page.getByRole('group', { name: language === 'zh' ? '连接方式' : 'Connect with' }).getByRole('button');
      const shot = async (name: string) => {
        await expectNoHorizontalOverflow(page);
        if (!shots) return;
        // The page scrolls inside the window, so a tall window shows all of it.
        await page.setViewportSize({ width, height: 2300 });
        await page.screenshot({ path: `${shots}/${language}-${width}-${name}.png`, animations: 'disabled' });
        await page.setViewportSize({ width, height });
      };
      await shot('empty');
      await page.locator('input[type=password]').fill(KEY);
      await page.getByRole('combobox', { name: language === 'zh' ? '模型' : 'Model', exact: true }).selectOption('gpt-model');
      await page.getByRole('button', { name: language === 'zh' ? '测试连接' : 'Test connection' }).click();
      await expect(page.getByText(language === 'zh' ? '可以用。' : 'It works.')).toBeVisible();
      await shot('key');
      await page.getByRole('button', { name: language === 'zh' ? '保存并使用' : 'Save and use' }).click();
      await expect(page.getByRole('combobox')).toHaveCount(3);
      await shot('drawing');
      await kinds.nth(1).click();
      await shot('openrouter');
      await kinds.nth(2).click();
      await page.getByPlaceholder('https://').fill('http://');
      await shot('custom');
      await page.getByPlaceholder('https://').fill('https://own.test/v1');
      await shot('custom-models');
    });

    test(`the ChatGPT plan fits a phone ${width} pixels wide in ${language}`, async ({ page }) => {
      const zh = language === 'zh';
      await page.setViewportSize({ width, height });
      await serveChatGPT(page, [{ id: 'oaiapp_1', email: 'a-rather-long-address-of-somebody@example.com' }]);
      await openSettings(page, language);
      const shot = async (name: string) => {
        await expectNoHorizontalOverflow(page);
        if (shots) await page.screenshot({ path: `${shots}/${language}-${width}-chatgpt-${name}.png`, animations: 'disabled' });
      };
      await page.getByRole('button', { name: 'ChatGPT', exact: true }).click();
      const button = page.getByRole('button', { name: zh ? '用 ChatGPT 继续' : 'Continue with ChatGPT' });
      await button.scrollIntoViewIfNeeded();
      await shot('out');
      await button.click();
      const welcome = page.getByRole('button', { name: zh ? '知道了' : 'Got it' });
      await expect(welcome).toBeInViewport();
      await shot('welcome');
      await welcome.click();
      await page.getByRole('combobox', { name: zh ? '模型' : 'Model', exact: true }).selectOption('GPT Limit');
      await page.getByRole('button', { name: zh ? '测试连接' : 'Test connection' }).click();
      await expect(page.getByText(zh ? 'ChatGPT 的用量到上限了' : 'A usage limit of ChatGPT is reached')).toBeVisible();
      await page.getByText('me@example.com').scrollIntoViewIfNeeded();
      await shot('in');
    });
  }
}
