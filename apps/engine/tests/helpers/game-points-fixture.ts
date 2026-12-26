import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createDefaultSave } from '../../src/types.ts';
import { createCanonicalSaveRecord, type CanonicalSaveRecord } from '../../worker/canonical-save.ts';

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
  const token = (uid: string, options: { key?: CryptoKey; projectId?: string; expires?: string; emailVerified?: boolean } = {}) => {
    const projectId = options.projectId ?? PROJECT_ID;
    return new SignJWT({ email_verified: options.emailVerified ?? true }).setProtectedHeader({ alg: 'RS256', kid: 'isolated' }).setSubject(uid)
      .setIssuer(`https://securetoken.google.com/${projectId}`).setAudience(projectId)
      .setIssuedAt().setExpirationTime(options.expires ?? '10m').sign(options.key ?? privateKey);
  };
  return { projectId: PROJECT_ID, blocked, token };
}

export function explorationSave(uid: string): CanonicalSaveRecord {
  return createCanonicalSaveRecord({
    uid,
    profile: { name: uid, profession: '', gender: '', other: '' },
    game: createDefaultSave('anthromyth', 'town', 'zh'),
  });
}

/** The apartment needs only a published town. */
export function explorationWorld(): string {
  const metadata = {
    world: { id: 'anthromyth' },
    areas: [
      { id: 'town', type: 'town' },
      { id: 'forest', type: 'adventure', unlocked: true },
    ],
  };
  const locale = { metadata, campaigns: [] };
  return JSON.stringify({ schemaVersion: 1, worldId: 'anthromyth', revision: 1, locales: { en: locale, zh: locale } });
}
