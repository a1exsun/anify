// worker/auth.ts — Shared Firebase auth middleware for Hono routes

import { createMiddleware } from 'hono/factory';
import { EMAIL_NOT_VERIFIED, verifyFirebaseToken } from '@anify/firebase-auth';

export { EMAIL_NOT_VERIFIED };

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface AuthPayload {
  uid: string;
  email?: string;
  emailVerified: boolean;
}

type AuthEnv = { Bindings: Env; Variables: { auth: AuthPayload } };

// ---------------------------------------------------------------------------
// Token verification
// ---------------------------------------------------------------------------

function isE2EAuthEnabled(env: Pick<Env, 'ENVIRONMENT' | 'ANIFY_ENABLE_E2E_AUTH'>): boolean {
  if (env.ENVIRONMENT === 'production') return false;
  return env.ANIFY_ENABLE_E2E_AUTH === '1' || env.ANIFY_ENABLE_E2E_AUTH === 'true';
}

function resolveLocalE2EAuth(token: string, env: Env): AuthPayload | null {
  if (!isE2EAuthEnabled(env)) return null;
  if (!env.ANIFY_E2E_AUTH_TOKEN || token !== env.ANIFY_E2E_AUTH_TOKEN) return null;
  const uid = env.ANIFY_E2E_AUTH_UID?.trim();
  if (!uid) throw new Error('ANIFY_E2E_AUTH_UID is required when E2E auth is enabled');
  return {
    uid,
    email: env.ANIFY_E2E_AUTH_EMAIL,
    emailVerified: true,
  };
}

export async function resolveAuthPayloadFromToken(token: string, env: Env): Promise<AuthPayload> {
  if (env.ENVIRONMENT === 'production' && env.ANIFY_E2E_AUTH_TOKEN && token === env.ANIFY_E2E_AUTH_TOKEN) {
    throw new Error('E2E auth is disabled in production');
  }
  const local = resolveLocalE2EAuth(token, env);
  if (local) return local;
  if (!isE2EAuthEnabled(env) && env.ANIFY_E2E_AUTH_TOKEN && token === env.ANIFY_E2E_AUTH_TOKEN) {
    throw new Error('E2E auth is disabled');
  }
  const { uid, email } = await verifyFirebaseToken(token, env.FIREBASE_PROJECT_ID);
  return { uid, email, emailVerified: true };
}

export function bearerToken(value: string | null | undefined): string | null {
  const match = value?.match(/^Bearer\s+(.+)$/iu);
  return match?.[1]?.trim() || null;
}

// ---------------------------------------------------------------------------
// Auth middleware
// ---------------------------------------------------------------------------

export const authMiddleware = createMiddleware<AuthEnv>(async (c, next) => {
  const token = bearerToken(c.req.header('Authorization'));

  if (!token) {
    return c.json({ error: 'Missing authentication token' }, 401);
  }

  try {
    const auth = await resolveAuthPayloadFromToken(token, c.env);
    c.set('auth', auth);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid token';
    return c.json({ error: message }, message === EMAIL_NOT_VERIFIED ? 403 : 401);
  }

  await next();
});
