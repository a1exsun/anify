import { Hono } from 'hono';
import type { WorldMetadata } from '../../../src/types/world-metadata.ts';
import { KvDataProvider } from '../../../src/adapters/server/KvDataProvider.ts';
import { resolveEngineLanguage } from '../../../src/i18n.ts';
import { projectWorld } from '../../world-projection.ts';

type WorldsEnv = { Bindings: Pick<Env, 'HOME_WORLD_ID' | 'WORLD_DATA'> };

const app = new Hono<WorldsEnv>();

async function getWorldMetadataFromKv(
  kv: KVNamespace,
  worldId: string,
  language?: string | null,
): Promise<WorldMetadata | null> {
  return new KvDataProvider(kv).findWorld(worldId, resolveEngineLanguage(language));
}

app.get('/', async (c) => {
  const language = resolveEngineLanguage(c.req.query('language'));
  const provider = new KvDataProvider(c.env.WORLD_DATA);
  const worldIds = await provider.listWorlds();
  return c.json(await Promise.all(worldIds.map((worldId) => provider.loadWorldMeta(worldId, language))));
});

// `home` is the world every player starts in, so that clients never need its name.
app.get('/:worldId/metadata', async (c) => {
  const requested = c.req.param('worldId');
  const worldId = requested === 'home' ? c.env.HOME_WORLD_ID : requested;
  const language = resolveEngineLanguage(c.req.query('language'));
  const fromKv = await getWorldMetadataFromKv(c.env.WORLD_DATA, worldId, language);
  if (!fromKv) return c.json({ error: 'World not found' }, 404);
  return c.json({ ...projectWorld(fromKv), isHome: worldId === c.env.HOME_WORLD_ID });
});

export default app;
