import useSWR from 'swr';

/** Where the local start answers for the ChatGPT plan of the player. OpenAI allows a public website this only after an application, so no build knows it. */
export const PLAN_ADDRESS = import.meta.env.DEV ? '/__local/chatgpt' : '';
const WELCOMED_KEY = 'anify-chatgpt-welcomed';

export interface Account {
  /** Of the player who is signed in. */
  email: string | null;
  problem?: 'declined' | 'expired' | 'other_account' | 'failed' | 'not_revoked';
  /** Those that have signed in here before, the last one at the end. */
  accounts: { id: string; email: string }[];
}

async function send(path: string, body?: object) {
  const response = await fetch(PLAN_ADDRESS + path, body && { method: 'POST', body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`The local start answered ${response.status}.`);
  return response.json();
}

/** Without data outside of the local start. */
export const usePlan = () => useSWR<Account>(PLAN_ADDRESS && '/account', (path: string) => send(path), { shouldRetryOnError: false });

/** Where the browser signs in. Without an account that was here before, the player chooses one there. */
export const loginAddress = async (account: string): Promise<string> => (await send('/login', account ? { account } : {})).url;
export const logout = () => send('/logout', {});

export const isWelcomed = () => localStorage.getItem(WELCOMED_KEY) !== null;
export const keepWelcomed = () => localStorage.setItem(WELCOMED_KEY, '1');
