import type { BrowserContext } from '@playwright/test';

const segment = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
export const idToken = (uid: string, lifetime = 3600) => {
  const now = Math.floor(Date.now() / 1000);
  return `${segment({ alg: 'none' })}.${segment({ sub: uid, user_id: uid, iat: now, exp: now + lifetime })}.synthetic`;
};
export const claimsOf = (token: string) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) as { sub: string; exp: number };

/** Synthetic accounts named by the local part of their email. The Firebase SDK, its session and its checks are the real ones. */
export async function installAccounts(context: BrowserContext) {
  await context.route('https://identitytoolkit.googleapis.com/**', (route) => {
    const { pathname } = new URL(route.request().url());
    const body = route.request().postDataJSON() as { email?: string; password?: string; idToken?: string };
    if (pathname.endsWith(':signInWithPassword') && body.password !== 'synthetic') {
      return route.fulfill({ status: 400, json: { error: { code: 400, message: /^[A-Z_]+$/.test(body.password!) ? body.password : 'INVALID_LOGIN_CREDENTIALS' } } });
    }
    if (/:(signInWithPassword|signUp)$/.test(pathname)) {
      const uid = body.email!.split('@')[0];
      return route.fulfill({ json: { localId: uid, email: body.email, idToken: idToken(uid), refreshToken: 'synthetic-refresh', expiresIn: '3600' } });
    }
    if (pathname.endsWith(':lookup')) {
      const uid = claimsOf(body.idToken!).sub;
      return route.fulfill({ json: { users: [{ localId: uid, email: `${uid}@example.test`, emailVerified: uid !== 'unverified', providerUserInfo: [] }] } });
    }
    if (pathname.endsWith(':sendOobCode')) return route.fulfill({ json: { email: 'unverified@example.test' } });
    return route.abort();
  });
}
