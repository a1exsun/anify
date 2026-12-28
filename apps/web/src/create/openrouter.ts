import { PROVIDERS, sendToService, ServiceError } from './providers.ts';

/** Kept only until the player is back from OpenRouter. */
const STORAGE_KEY = 'anify-openrouter-login';

/** The sign-in that the player has just come back from: the new key, or null when the player refused. */
let login: Promise<string | null> | null = null;
export const openRouterLogin = () => login;
export const closeOpenRouterLogin = () => { login = null; };

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
/** The debug tools show the page in a frame, where no sign-in may open. */
const framed = () => window !== window.top;
const secret = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

/** Leaves for OpenRouter, which sends the player back to the settings with a code. */
export async function startOpenRouterLogin(): Promise<void> {
  const [state, verifier] = [secret(), secret()];
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ state, verifier, framed: framed() }));
  window.top!.location.assign(`https://openrouter.ai/auth?${new URLSearchParams({
    callback_url: `${window.location.origin}/settings`, code_challenge: challenge, code_challenge_method: 'S256', state, key_label: 'Anify',
  })}`);
}

/** Runs before anything else on the page, so that nothing sees the code in the address. */
export function catchOpenRouterReturn(): void {
  if (window.location.pathname !== '/settings') return;
  const pending = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null') as { state: string; verifier: string; framed: boolean } | null;
  // The address reaches the window around the frame first, and the code works only once.
  if (pending && pending.framed !== framed()) return;
  sessionStorage.removeItem(STORAGE_KEY);
  const query = new URLSearchParams(window.location.search);
  const code = query.get('code');
  if (!pending && !code) return;
  window.history.replaceState(window.history.state, '', window.location.pathname);
  login = code ? exchange(code, query.get('state') === pending?.state ? pending?.verifier : undefined) : Promise.resolve(null);
  // The settings show the error once they are there.
  login.catch(() => undefined);
}

async function exchange(code: string, verifier: string | undefined): Promise<string> {
  if (!verifier) throw new Error('This sign-in was not started here.');
  const response = await sendToService(`${PROVIDERS.openrouter.baseUrl}/auth/keys`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }),
  });
  if (!response.ok) throw new ServiceError(response.status, await response.text());
  return (await response.json() as { key: string }).key;
}
