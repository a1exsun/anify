import { globSync } from 'node:fs';
import { join } from 'node:path';
import { readModule } from '../../../apps/engine/scripts/publish-module.ts';
import { engineWorker as sharedWorker, RuntimeResponse, runtimeService, seedEngine } from '../../../apps/engine/tests/helpers/local-engine.ts';
import { modulePublication } from '../../../packages/module-contract/src/modules.ts';
import type { LocalContext } from '../context.ts';
import { fakeModel } from '../models.ts';
import { MODEL_ORIGIN } from './shell.ts';

/** The answers of apps/billing for an account that has used nothing, since no model runs here. */
function billing(path: string): [body: unknown, init?: { status: number }] {
  if (path.endsWith('/usage/events')) return [{ items: [], total: 0 }];
  if (path.endsWith('/usage/summary')) return [{
    userId: 'local-player', lifetimeUsedTokens: 0, lifetimeUsedUsd: 0, remainingUsd: null,
    entitlement: {
      userId: 'local-player', activePeriod: null, periods: [], nextEntitlementStart: null,
      monthlyQuotaTokens: 0, monthlyRemainingTokens: 0, monthlyUsedTokens: 0, topupRemainingTokens: 5000,
    },
  }];
  return [{ code: 'code-invalid' }, { status: 400 }];
}

export async function engineWorker({ projectId, homeWorldId, origins, secrets }: LocalContext, jwk: object, github: string) {
  const worker = await sharedWorker({
    FIREBASE_PROJECT_ID: projectId,
    HOME_WORLD_ID: homeWorldId,
    CORS_ORIGIN: [origins.web, origins.studio].join(','),
    // Web passes these on to Engine, so that its page may show them as its own.
    ANIFY_MEDIA_ORIGIN: origins.web,
    ANIFY_MEDIA_SIGNING_KEY: secrets.media,
  }, jwk);
  const askGitHub = runtimeService(async ({ url, method, headers, body }) => fetch(url, { method, headers: Object.fromEntries(headers), body, duplex: 'half' } as RequestInit));
  return {
    ...worker,
    name: 'engine',
    serviceBindings: { STUDIO_ADMIN_ACCESS: { name: 'studio', entrypoint: 'AdminAccess' } },
    outboundService: async (request: Request) => {
      const { origin, hostname, pathname } = new URL(request.url);
      if (origin === github) return askGitHub(request);
      if (origin === MODEL_ORIGIN) {
        const answer = await fakeModel(request);
        return new RuntimeResponse(answer.body, { status: answer.status, headers: Object.fromEntries(answer.headers) });
      }
      if (!hostname.endsWith('.cloudfunctions.net')) return worker.outboundService(request);
      return RuntimeResponse.json(...billing(pathname));
    },
  };
}

/** Every start publishes the rooms and worlds of this checkout again, so a changed file needs only a restart. */
export async function fillEngine({ root, empty }: LocalContext, runtime: any) {
  await seedEngine(runtime, 'engine');
  if (empty) return;
  const [assets, data] = [await runtime.getR2Bucket('GS_ASSETS', 'engine'), await runtime.getKVNamespace('WORLD_DATA', 'engine')];
  const folders = globSync('{rooms,worlds}/*/', { cwd: root }).map((folder) => join(root, folder));
  for (const folder of folders) {
    const module = await readModule(folder);
    const { files, entry } = await modulePublication(module.kind, module.files, 1);
    for (const { key, bytes, type } of files) await assets.put(key, bytes, { httpMetadata: { contentType: type } });
    await data.put(entry.key, entry.value);
  }
}
