import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose'

const { publicKey, privateKey } = await generateKeyPair('RS256')

/** What Google would publish for the tokens below. Give it to `serveKeys` in the process that runs the Worker. */
export const keySet = { keys: [{ ...(await exportJWK(publicKey)), alg: 'RS256', kid: 'test' }] }

export const PROJECT = 'studio-test'

/** A Firebase token as the real sign-in issues it, but signed with a key of this test run. */
export const firebaseToken = (
  uid: string,
  claims: JWTPayload = {},
  { issuer = `https://securetoken.google.com/${PROJECT}`, audience = PROJECT, expires = '1h', key = privateKey } = {}
) =>
  new SignJWT({ email: `${uid}@test.invalid`, email_verified: true, ...claims }).setProtectedHeader({ alg: 'RS256', kid: 'test' })
    .setSubject(uid).setIssuer(issuer).setAudience(audience).setExpirationTime(expires).sign(key)
