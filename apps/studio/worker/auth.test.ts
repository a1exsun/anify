import { expect, it, vi } from 'vitest'
import { contentDb } from '../tests/fixtures/content-db.ts'
import { firebaseToken, keySet, PROJECT } from '../tests/fixtures/firebase.ts'
import { serveKeys } from '../tests/fixtures/serve-keys.ts'
import app from './index.ts'

vi.mock('cloudflare:workers', () => import('../tests/fixtures/cloudflare-workers.ts'))
// Only the download of Google's keys is replaced; the token itself is really checked.
serveKeys(keySet)

async function signIn(authorization: string) {
  const { prepare } = contentDb()
  const response = await app.request('https://studio.test/api/session', { headers: { Authorization: authorization } }, {
    ENVIRONMENT: 'production', FIREBASE_PROJECT_ID: PROJECT, CONTENT_DB: { prepare },
  } as unknown as Env)
  return response.status
}

it('leaves the check of a token to @anify/firebase-auth and refuses a user without a verified email', async () => {
  expect(await signIn(`Bearer ${await firebaseToken('alice')}`)).toBe(200)
  expect(await signIn(`Bearer ${await firebaseToken('alice', { email_verified: false })}`)).toBe(401)
})
