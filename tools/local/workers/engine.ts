import { companionWorld, publishedWorld } from '../../../apps/engine/tests/helpers/companion-worlds.ts';
import { engineWorker as sharedWorker, seedEngine } from '../../../apps/engine/tests/helpers/local-engine.ts';
import type { LocalContext } from '../context.ts';

export async function engineWorker({ projectId, homeWorldId, origins, secrets }: LocalContext, jwk: object) {
  return {
    name: 'engine',
    ...await sharedWorker({
      FIREBASE_PROJECT_ID: projectId,
      HOME_WORLD_ID: homeWorldId,
      CORS_ORIGIN: [origins.web, origins.studio].join(','),
      GAME_ORIGIN: origins.games,
      // Web passes these on to Engine, so that its page may show them as its own.
      ANIFY_MEDIA_ORIGIN: origins.web,
      ANIFY_MEDIA_SIGNING_KEY: secrets.media,
    }, jwk),
  };
}

export async function fillEngine({ homeWorldId }: LocalContext, runtime: any) {
  await seedEngine(runtime, 'engine');
  const worlds = await runtime.getKVNamespace('WORLD_DATA', 'engine');
  const [key, world] = publishedWorld(companionWorld(homeWorldId));
  if (!await worlds.get(key)) await worlds.put(key, world);
}
