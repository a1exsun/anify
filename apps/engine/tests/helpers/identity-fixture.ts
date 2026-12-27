import { exportJWK, generateKeyPair, SignJWT } from 'jose';

const PROJECT_ID = 'isolated-test';
const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

/**
 * Replaces every outbound request of this process. The real token verifier then
 * reads a throwaway local key, and any other destination fails and is recorded.
 */
export async function isolateIdentity() {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const jwk = { ...await exportJWK(publicKey), kid: 'isolated', alg: 'RS256', use: 'sig' };
  const blocked: string[] = [];
  globalThis.fetch = async (input) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url === JWKS_URL) return Response.json({ keys: [jwk] });
    blocked.push(url);
    throw new Error('Outbound requests are disabled in isolated tests');
  };
  const token = (uid: string, { emailVerified = true } = {}) =>
    new SignJWT({ email: 'player@fixture.invalid', email_verified: emailVerified }).setProtectedHeader({ alg: 'RS256', kid: 'isolated' }).setSubject(uid)
      .setIssuer(`https://securetoken.google.com/${PROJECT_ID}`).setAudience(PROJECT_ID)
      .setIssuedAt().setExpirationTime('10m').sign(privateKey);
  return { projectId: PROJECT_ID, blocked, token };
}
