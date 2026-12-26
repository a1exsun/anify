import { generateKeyPair, SignJWT, type JWTPayload } from 'jose'
import { expect, it, vi } from 'vitest'
import { contentDb } from '../tests/fixtures/content-db.ts'
import app from './index.ts'

vi.mock('cloudflare:workers', () => import('../tests/fixtures/cloudflare-workers.ts'))
const { publicKey, privateKey } = await vi.hoisted(async () => (await import('jose')).generateKeyPair('RS256'))
// Only the download of Google's keys is replaced; the token itself is really checked.
vi.mock('jose', async (original) => ({ ...(await original<typeof import('jose')>()), createRemoteJWKSet: () => () => publicKey }))

const PROJECT = 'studio-project'
const person = { email: 'alice@test.invalid', email_verified: true }
const token = (claims: JWTPayload = {}, { issuer = `https://securetoken.google.com/${PROJECT}`, audience = PROJECT, expires = '1h', key = privateKey, sub = 'alice' } = {}) =>
  new SignJWT({ ...person, ...claims }).setProtectedHeader({ alg: 'RS256' })
    .setSubject(sub).setIssuer(issuer).setAudience(audience).setExpirationTime(expires).sign(key)

async function signIn(authorization: string, vars: Record<string, string> = {}) {
  const { prepare } = contentDb()
  const response = await app.request('https://studio.test/api/session', { headers: { Authorization: authorization } }, {
    ENVIRONMENT: 'production', FIREBASE_PROJECT_ID: PROJECT, CONTENT_DB: { prepare }, ...vars,
  } as unknown as Env)
  return response.status
}

it('signs in only with a current Firebase token of this project and a verified email', async () => {
  const valid = await token()
  expect(await signIn(`Bearer ${valid}`)).toBe(200)
  const refused = {
    'unverified email': await token({ email_verified: false }),
    'no email': await token({ email: undefined }),
    'no account': await token({}, { sub: '' }),
    'another project': await token({}, { audience: 'other' }),
    'another issuer': await token({}, { issuer: 'https://securetoken.google.com/other' }),
    'expired': await token({}, { expires: '-1h' }),
    'another key': await token({}, { key: (await generateKeyPair('RS256')).privateKey }),
  }
  for (const [name, value] of Object.entries(refused)) expect([name, await signIn(`Bearer ${value}`)]).toEqual([name, 401])
  expect(await signIn(`Basics ${valid}`)).toBe(401)
})

it('takes the test token only outside production and only with a complete identity', async () => {
  const test = { ANIFY_E2E_AUTH_TOKEN: 'test-token', ANIFY_E2E_AUTH_UID: 'tester', ANIFY_E2E_AUTH_EMAIL: 'tester@test.invalid' }
  const preview = { ...test, ENVIRONMENT: 'preview' }
  expect(await signIn('Bearer test-token', preview)).toBe(200)
  expect(await signIn('Bearer test-token', test)).toBe(401)
  expect(await signIn('Bearer test-token', { ...preview, ANIFY_E2E_AUTH_UID: '' })).toBe(401)
  expect(await signIn('Bearer test-token', { ...preview, ANIFY_E2E_AUTH_EMAIL: '' })).toBe(401)
  expect(await signIn('Bearer ', { ...preview, ANIFY_E2E_AUTH_TOKEN: '' })).toBe(401)
})
