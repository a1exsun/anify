import { createRemoteJWKSet, jwtVerify } from 'jose'
import { createMiddleware } from 'hono/factory'

interface AuthUser {
  uid: string
  email: string
  testSession?: boolean
}

type AuthBindings = Omit<Env, 'ENVIRONMENT'> & {
  ENVIRONMENT: string
  ANIFY_E2E_AUTH_TOKEN?: string
}

export type StudioWorkerContext = {
  Bindings: AuthBindings
  Variables: { auth: AuthUser }
}

const GOOGLE_JWKS = createRemoteJWKSet(
  new URL(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
  )
)

async function verifyFirebaseToken(
  token: string,
  projectId: string
): Promise<AuthUser> {
  const { payload } = await jwtVerify(token, GOOGLE_JWKS, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
  })
  if (!payload.sub || typeof payload.email !== 'string') {
    throw new Error('Firebase token must include uid and email')
  }
  if (payload.email_verified !== true) {
    throw new Error('Verified email is required')
  }
  return { uid: payload.sub, email: payload.email }
}

function resolvePreviewToken(token: string, env: AuthBindings): AuthUser | null {
  if (env.ENVIRONMENT === 'production') return null
  if (!env.ANIFY_E2E_AUTH_TOKEN || token !== env.ANIFY_E2E_AUTH_TOKEN) {
    return null
  }
  if (!env.ANIFY_E2E_AUTH_UID || !env.ANIFY_E2E_AUTH_EMAIL) {
    throw new Error('Preview auth identity is not configured')
  }
  return {
    uid: env.ANIFY_E2E_AUTH_UID,
    email: env.ANIFY_E2E_AUTH_EMAIL,
    testSession: true,
  }
}

async function upsertUser(db: D1Database, user: AuthUser): Promise<void> {
  await db
    .prepare(
      `INSERT INTO users (uid, email, created_at, updated_at)
       VALUES (?1, ?2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       ON CONFLICT(uid) DO UPDATE SET
         email = excluded.email,
         updated_at = CURRENT_TIMESTAMP`
    )
    .bind(user.uid, user.email)
    .run()
}

export const authMiddleware = createMiddleware<StudioWorkerContext>(
  async (c, next) => {
    const header = c.req.header('Authorization')
    if (!header?.startsWith('Bearer ')) {
      return c.json({ error: 'Missing authentication token' }, 401)
    }

    let user: AuthUser
    try {
      const token = header.slice(7)
      user =
        resolvePreviewToken(token, c.env) ??
        (await verifyFirebaseToken(token, c.env.FIREBASE_PROJECT_ID))
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Invalid token'
      return c.json({ error: message }, 401)
    }
    // Outside the check above: a failing database is no reason to sign the user out.
    await upsertUser(c.env.CONTENT_DB, user)

    c.set('auth', user)
    await next()
  }
)
