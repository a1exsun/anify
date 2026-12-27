import { verifyFirebaseToken } from '@anify/firebase-auth'
import { createMiddleware } from 'hono/factory'

interface AuthUser {
  uid: string
  email: string
}

export type StudioWorkerContext = {
  Bindings: Env
  Variables: { auth: AuthUser }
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
      user = await verifyFirebaseToken(header.slice(7), c.env.FIREBASE_PROJECT_ID)
    } catch {
      return c.json({ error: 'Sign in is required' }, 401)
    }
    // Outside the check above: a failing database is no reason to sign the user out.
    await upsertUser(c.env.CONTENT_DB, user)

    c.set('auth', user)
    await next()
  }
)
