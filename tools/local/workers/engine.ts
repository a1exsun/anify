import { companionWorld, publishedWorld } from '../../../apps/engine/tests/helpers/companion-worlds.ts';
import { engineWorker as sharedWorker, RuntimeResponse, seedEngine } from '../../../apps/engine/tests/helpers/local-engine.ts';
import type { LocalContext } from '../context.ts';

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

export async function engineWorker({ projectId, homeWorldId, origins, secrets }: LocalContext, jwk: object) {
  const worker = await sharedWorker({
    FIREBASE_PROJECT_ID: projectId,
    HOME_WORLD_ID: homeWorldId,
    CORS_ORIGIN: [origins.web, origins.studio].join(','),
    GAME_ORIGIN: origins.games,
    // Web passes these on to Engine, so that its page may show them as its own.
    ANIFY_MEDIA_ORIGIN: origins.web,
    ANIFY_MEDIA_SIGNING_KEY: secrets.media,
  }, jwk);
  return {
    ...worker,
    name: 'engine',
    outboundService: async (request: Request) => {
      const { hostname, pathname } = new URL(request.url);
      if (!hostname.endsWith('.cloudfunctions.net')) return worker.outboundService(request);
      return RuntimeResponse.json(...billing(pathname));
    },
  };
}

export async function fillEngine({ homeWorldId }: LocalContext, runtime: any) {
  await seedEngine(runtime, 'engine');
  const worlds = await runtime.getKVNamespace('WORLD_DATA', 'engine');
  const [key, world] = publishedWorld(companionWorld(homeWorldId));
  if (!await worlds.get(key)) await worlds.put(key, world);
}
