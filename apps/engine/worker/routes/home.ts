import { Hono } from 'hono';
import { KvDataProvider } from '../../src/adapters/server/KvDataProvider.ts';
import { resolveEngineLanguage } from '../../src/i18n.ts';

const app = new Hono<{ Bindings: Pick<Env, 'WORLD_DATA'> }>();

app.get('/scenes', async (c) => {
  const worldId = c.req.query('worldId') || 'anthromyth';
  const language = resolveEngineLanguage(c.req.query('language'));
  const provider = new KvDataProvider(c.env.WORLD_DATA);
  try {
    if (!await provider.findWorld(worldId, language)) return c.json({ error: 'World not found' }, 404);
    const scenes = await provider.loadSceneCatalog(worldId, language);
    c.header('Cache-Control', 'public, max-age=0, must-revalidate');
    return c.json({ worldId, generatedAt: new Date().toISOString(), scenes });
  } catch (error) {
    console.error('[home/scenes] Published catalog read failed', { worldId, error: error instanceof Error ? error.message : 'unknown' });
    return c.json({ error: 'scene_catalog_unavailable' }, 502);
  }
});

export default app;
