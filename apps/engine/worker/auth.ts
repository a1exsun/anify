// worker/auth.ts — Shared Firebase auth middleware for Hono routes

import { createMiddleware } from 'hono/factory';
import { jwtVerify, createRemoteJWKSet } from 'jose';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface AuthPayload {
  uid: string;
  email?: string;
  emailVerified: boolean;
}

/** Anybody can register the address of somebody else. Web shows its own text for this code. */
export const EMAIL_NOT_VERIFIED = 'EMAIL_NOT_VERIFIED';

type AuthEnv = { Bindings: Env; Variables: { auth: AuthPayload } };
type AuthVerifier = (token: string, projectId: string) => Promise<AuthPayload>;

// ---------------------------------------------------------------------------
// Firebase JWT verification
// ---------------------------------------------------------------------------

const GOOGLE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

async function verifyFirebaseToken(token: string, projectId: string): Promise<AuthPayload> {
  const { payload } = await jwtVerify(token, GOOGLE_JWKS, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
  });

  const uid = payload.sub;
  if (!uid) throw new Error('Missing sub claim');

  return {
    uid,
    email: payload.email as string | undefined,
    emailVerified: payload.email_verified === true,
  };
}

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

export async function resolveAuthPayloadFromToken(
  token: string,
  env: Env,
  verifier: AuthVerifier = verifyFirebaseToken,
): Promise<AuthPayload> {
  if (env.ENVIRONMENT === 'production' && env.ANIFY_E2E_AUTH_TOKEN && token === env.ANIFY_E2E_AUTH_TOKEN) {
    throw new Error('E2E auth is disabled in production');
  }
  const local = resolveLocalE2EAuth(token, env);
  if (local) return local;
  if (!isE2EAuthEnabled(env) && env.ANIFY_E2E_AUTH_TOKEN && token === env.ANIFY_E2E_AUTH_TOKEN) {
    throw new Error('E2E auth is disabled');
  }
  const user = await verifier(token, env.FIREBASE_PROJECT_ID);
  if (!user.emailVerified) throw new Error(EMAIL_NOT_VERIFIED);
  return user;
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
