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

async function saveUser(db: D1Database, { uid, email }: AuthUser): Promise<void> {
  const save = db
    .prepare(
      `INSERT INTO users (uid, email, created_at, updated_at)
       VALUES (?1, ?2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       ON CONFLICT(uid) DO UPDATE SET
         email = excluded.email,
         updated_at = CURRENT_TIMESTAMP`
    )
    .bind(uid, email)
  try {
    await save.run()
  } catch {
    // Most likely an earlier account has this email. The token proves that the email belongs to this one now, so it takes over.
    // Everything else that failed does so again below. The admin role, uploaded games and the right to publish them stay behind.
    const previous = await db
      .prepare('SELECT uid FROM users WHERE email = ?1 AND uid <> ?2')
      .bind(email, uid)
      .first<{ uid: string }>()
    const from = previous?.uid ?? null
    await db.batch([
      // Other rows still name the earlier account, so it stays, with its uid in place of the email.
      db.prepare('UPDATE users SET email = uid WHERE uid = ?1').bind(from),
      save,
      ...['UPDATE worlds SET owner_uid = ?1 WHERE owner_uid = ?2',
        'UPDATE module_drafts SET owner_uid = ?1 WHERE owner_uid = ?2',
        'UPDATE module_owners SET owner_uid = ?1 WHERE owner_uid = ?2',
        'UPDATE OR REPLACE world_members SET user_uid = ?1 WHERE user_uid = ?2',
      ].map((sql) => db.prepare(sql).bind(uid, from)),
      db.prepare('DELETE FROM world_members WHERE user_uid = ?1 AND world_id IN (SELECT id FROM worlds WHERE owner_uid = ?1)').bind(uid),
    ])
  }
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
    await saveUser(c.env.CONTENT_DB, user)

    c.set('auth', user)
    await next()
  }
)
