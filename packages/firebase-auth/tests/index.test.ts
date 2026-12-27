import assert from 'node:assert/strict';
import test from 'node:test';
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey, type JWTPayload } from 'jose';
import { verifyFirebaseToken } from '../index.ts';

const PROJECT = 'demo-project';
const EXPIRES_AT = Math.floor(Date.now() / 1000) + 300;
const google = await generateKeyPair('RS256');
const stranger = await generateKeyPair('RS256');
// Google announces one algorithm. A second one shows that the check does not take whatever is announced.
const pss = await generateKeyPair('PS256');
globalThis.fetch = async (input) => {
  assert.match(String(input), /^https:\/\/www\.googleapis\.com\/service_accounts\/v1\/jwk\//);
  return Response.json({ keys: [{ ...await exportJWK(google.publicKey), kid: 'google' }, { ...await exportJWK(pss.publicKey), kid: 'pss' }] });
};

const valid: JWTPayload = {
  iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: 'user-123', exp: EXPIRES_AT, email: 'user@example.test', email_verified: true,
};
const verify = async (claims: JWTPayload = {}, key: CryptoKey = google.privateKey, header = { alg: 'RS256', kid: 'google' }) =>
  verifyFirebaseToken(await new SignJWT({ ...valid, ...claims }).setProtectedHeader(header).sign(key), PROJECT);

test('a current token of this project with a verified email names its user', async () => {
  assert.deepEqual(await verify(), { uid: 'user-123', email: 'user@example.test', expiresAt: EXPIRES_AT });
});

test('every other token is refused', async () => {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const refused: Record<string, [() => Promise<unknown>, string | RegExp]> = {
    'no token': [() => verifyFirebaseToken('garbage', PROJECT), 'ERR_JWS_INVALID'],
    'no signature': [() => verifyFirebaseToken(`${encode({ alg: 'none' })}.${encode(valid)}.`, PROJECT), 'ERR_JOSE_ALG_NOT_ALLOWED'],
    'another key': [() => verify({}, stranger.privateKey), 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED'],
    'another algorithm': [() => verify({}, pss.privateKey, { alg: 'PS256', kid: 'pss' }), 'ERR_JOSE_ALG_NOT_ALLOWED'],
    'another issuer': [() => verify({ iss: 'https://securetoken.google.com/other' }), 'ERR_JWT_CLAIM_VALIDATION_FAILED'],
    'another project': [() => verify({ aud: 'other' }), 'ERR_JWT_CLAIM_VALIDATION_FAILED'],
    'just expired': [() => verify({ exp: EXPIRES_AT - 301 }), 'ERR_JWT_EXPIRED'],
    'no expiry': [() => verify({ exp: undefined }), 'ERR_JWT_CLAIM_VALIDATION_FAILED'],
    'no user': [() => verify({ sub: undefined }), /names no user/],
    'a blank user': [() => verify({ sub: ' ' }), /names no user/],
    'no email': [() => verify({ email: undefined }), /names no email/],
    'an unverified email': [() => verify({ email_verified: false }), /^Error: EMAIL_NOT_VERIFIED$/],
    'nothing about the email': [() => verify({ email_verified: undefined }), /^Error: EMAIL_NOT_VERIFIED$/],
    'a text instead of true': [() => verify({ email_verified: 'true' }), /^Error: EMAIL_NOT_VERIFIED$/],
  };
  for (const [name, [check, reason]] of Object.entries(refused)) {
    await assert.rejects(check, typeof reason === 'string' ? { code: reason } : reason, name);
  }
});
