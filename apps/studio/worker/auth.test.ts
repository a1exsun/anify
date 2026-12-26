import { generateKeyPair } from 'jose'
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

it('signs in only with a current Firebase token of this project and a verified email', async () => {
  const valid = await firebaseToken('alice')
  expect(await signIn(`Bearer ${valid}`)).toBe(200)
  const refused = {
    'unverified email': await firebaseToken('alice', { email_verified: false }),
    'no email': await firebaseToken('alice', { email: undefined }),
    'no account': await firebaseToken(''),
    'another project': await firebaseToken('alice', {}, { audience: 'other' }),
    'another issuer': await firebaseToken('alice', {}, { issuer: 'https://securetoken.google.com/other' }),
    'expired': await firebaseToken('alice', {}, { expires: '-1h' }),
    'another key': await firebaseToken('alice', {}, { key: (await generateKeyPair('RS256')).privateKey }),
  }
  for (const [name, value] of Object.entries(refused)) expect([name, await signIn(`Bearer ${value}`)]).toEqual([name, 401])
  expect(await signIn(`Basics ${valid}`)).toBe(401)
})
