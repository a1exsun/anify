// The one check of a sign-in token for Engine, Shell and Studio.

import { createRemoteJWKSet, jwtVerify } from 'jose';

/** Anybody can register the address of somebody else. Web shows its own text for this code. */
export const EMAIL_NOT_VERIFIED = 'EMAIL_NOT_VERIFIED';

const GOOGLE_KEYS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

/** Throws for every token that is not a current one of this project, and with EMAIL_NOT_VERIFIED for one without a verified email. */
export async function verifyFirebaseToken(token: string, projectId: string): Promise<{ uid: string; email: string; expiresAt: number }> {
  const { payload } = await jwtVerify(token, GOOGLE_KEYS, {
    algorithms: ['RS256'],
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
    requiredClaims: ['exp'],
  });
  const uid = payload.sub;
  if (!uid?.trim()) throw new Error('The token names no user');
  if (payload.email_verified !== true) throw new Error(EMAIL_NOT_VERIFIED);
  if (typeof payload.email !== 'string' || !payload.email) throw new Error('The token names no email');
  return { uid, email: payload.email, expiresAt: payload.exp! };
}
