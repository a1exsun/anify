import { Hono } from 'hono';
import type { WorldMetadata, WorldSummary } from '../../../src/types/world-metadata.ts';
import { KvDataProvider } from '../../../src/adapters/server/KvDataProvider.ts';
import { resolveEngineLanguage } from '../../../src/i18n.ts';
import { projectWorld } from '../../world-projection.ts';

type WorldsEnv = { Bindings: Pick<Env, 'WORLD_DATA'> };

const app = new Hono<WorldsEnv>();

async function getWorldMetaFromKv(
  kv: KVNamespace,
  worldId: string,
  language?: string | null,
): Promise<WorldSummary | null> {
  const provider = new KvDataProvider(kv);
  const world = await provider.findWorld(worldId, resolveEngineLanguage(language));
  return world ? provider.loadWorldMeta(worldId, resolveEngineLanguage(language)) : null;
}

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

app.get('/:worldId', async (c) => {
  const worldId = c.req.param('worldId');
  const language = resolveEngineLanguage(c.req.query('language'));
  const fromKv = await getWorldMetaFromKv(c.env.WORLD_DATA, worldId, language);
  if (!fromKv) return c.json({ error: 'World not found' }, 404);
  return c.json(fromKv);
});

app.get('/:worldId/metadata', async (c) => {
  const worldId = c.req.param('worldId');
  const language = resolveEngineLanguage(c.req.query('language'));
  const fromKv = await getWorldMetadataFromKv(c.env.WORLD_DATA, worldId, language);
  if (!fromKv) return c.json({ error: 'World not found' }, 404);
  return c.json(projectWorld(fromKv));
});

export default app;
