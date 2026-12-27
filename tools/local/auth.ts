// The sign-in of Firebase: its official emulator, inside this process. The command line of firebase-tools would add a second
// process, a check for updates and usage statistics, so this takes the emulator from the pinned package directly.

import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { decodeJwt, decodeProtectedHeader, exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import type { LocalContext } from './context.ts';

type Projects = Map<string, { users: Map<string, { validSince?: string }> }>;
const { createApp } = createRequire(import.meta.url)('firebase-tools/lib/emulator/auth/server.js') as {
  createApp(projectId: string, mode: 0, projects: Projects): Promise<(request: IncomingMessage, response: ServerResponse) => void>;
};

/** Stands for the test account in the settings of a program. */
export const LOCAL_TOKEN = 'local';

/** Signs again what the emulator leaves unsigned, because the Workers accept only signed tokens. */
export async function createSigner({ account, projectId }: Pick<LocalContext, 'account' | 'projectId'>) {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const header = { alg: 'RS256', kid: 'local' };
  const signed = (claims: JWTPayload) => new SignJWT(claims).setProtectedHeader(header).sign(privateKey);
  return {
    jwk: { ...await exportJWK(publicKey), ...header, use: 'sig' },
    sign: async (authorization: string): Promise<string> => {
      const token = authorization.replace(/^Bearer\s+/iu, '');
      // A program that builds rooms keeps one token, and those of the emulator end after an hour.
      if (token === LOCAL_TOKEN) return `Bearer ${await signed({
        iss: `https://securetoken.google.com/${projectId}`, aud: projectId, sub: account.uid, email: account.email, email_verified: true, exp: Math.floor(Date.now() / 1000) + 3600,
      })}`;
      try {
        if (decodeProtectedHeader(token).alg !== 'none') return authorization;
        return `Bearer ${await signed(decodeJwt(token))}`;
      } catch {
        return authorization; // Not a token. The Worker refuses it.
      }
    },
  };
}

/** The emulator keeps its accounts in memory, so every change is also written to the folder of the data. */
export async function startAuth({ state, origins, projectId, account }: LocalContext, print: (line: string) => void) {
  const projects: Projects = new Map();
  const app = await createApp(projectId, 0, projects);
  const file = join(state, 'accounts.json');
  const call = async (path: string, body?: unknown) => {
    const response = await fetch(origins.api + path, {
      method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
      headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    });
    if (!response.ok) throw new Error(`The login emulator answered ${response.status}: ${await response.text()}`);
    return response.json() as Promise<any>;
  };
  const accounts = `/identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts`;
  const save = async () => {
    const { users } = await call(`${accounts}:batchGet?maxResults=1000`);
    writeFileSync(`${file}.new`, JSON.stringify({ users }), { mode: 0o600 });
    renameSync(`${file}.new`, file);
  };
  const printed = new Set<string>();
  const mail = async () => {
    const { oobCodes } = await call(`/emulator/v1/projects/${projectId}/oobCodes`);
    // Two letters may be there by now.
    for (const { requestType, email, oobCode, oobLink } of oobCodes) {
      if (printed.has(oobCode)) continue;
      printed.add(oobCode);
      print(requestType === 'PASSWORD_RESET'
        ? `[邮件] 给 ${email} 重设密码：${origins.web}/login?oobCode=${oobCode}`
        : `[邮件] 给 ${email} 验证邮箱：${oobLink}`);
    }
  };
  let writing = Promise.resolve();
  const later = (work: () => Promise<void>) => { writing = writing.then(work).catch((error: Error) => print(error.message)); };

  return {
    handle(request: IncomingMessage, response: ServerResponse) {
      if (!['GET', 'OPTIONS'].includes(request.method!) && request.headers.authorization !== 'Bearer owner') response.once('finish', () => {
        if (response.statusCode !== 200) return;
        if (request.url!.includes('accounts:sendOobCode')) later(mail);
        later(save);
      });
      app(request, response);
    },
    /** Call it when `handle` answers under the address of the gateway. */
    async load() {
      const { users } = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {
        users: [{ localId: account.uid, email: account.email, rawPassword: account.password, emailVerified: true }],
      };
      await call(`${accounts}:batchCreate`, { users });
      // An import ends every session from before it, which would sign the browser out at each start.
      for (const { localId, validSince } of users) projects.get(projectId)!.users.get(localId)!.validSince = validSince;
    },
  };
}
