import { HTTPException } from 'hono/http-exception';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { authMiddleware, bearerToken, type AuthPayload } from '../../auth.ts';
import { loadLatestPrompts, promptDatabase } from '../../prompt-runtime.ts';
import { PromptValidationError, promptHash, validatePromptDocuments } from '../../prompt-contract.ts';

const app = new Hono<{ Bindings: Env; Variables: { auth: AuthPayload } }>();
app.use('*', authMiddleware);
app.use('*', bodyLimit({ maxSize: 600_000 }));
app.get('/latest', async c => {
  const bundle = await loadLatestPrompts(c.env);
  c.header('Cache-Control', 'private, no-store');
  c.header('ETag', `"${bundle.revision}-${bundle.hash}"`);
  if (c.req.header('If-None-Match') === `"${bundle.revision}-${bundle.hash}"`) return c.body(null, 304);
  return c.json(bundle);
});

app.use('/admin/*', async (c, next) => {
  if (c.env.ENVIRONMENT !== 'preview' && c.env.ENVIRONMENT !== 'development') return c.json({ error: 'Not found' }, 404);
  if (bearerToken(c.req.header('Authorization')) === c.env.ANIFY_E2E_AUTH_TOKEN) return c.json({ error: 'Firebase admin authentication required' }, 403);
  const user = await promptDatabase(c.env).withSession('first-primary').prepare('SELECT role FROM users WHERE uid = ?').bind(c.var.auth.uid).first<{ role: string }>();
  if (user?.role !== 'admin') return c.json({ error: 'Admin access required' }, 403);
  await next();
});
app.get('/admin/state', async c => {
  const row = await promptDatabase(c.env).withSession('first-primary').prepare('SELECT revision, draft_json, published_revision, published_hash FROM prompt_registry WHERE id = 1').first<{ revision: number; draft_json: string; published_revision: number; published_hash: string }>();
  if (!row) return c.json({ error: 'Prompt registry is not initialized' }, 503);
  return c.json({ revision: row.revision, documents: JSON.parse(row.draft_json), publishedRevision: row.published_revision, publishedHash: row.published_hash });
});
app.put('/admin/state', async c => {
  const body = await c.req.json<{ expectedRevision: number; documents: unknown }>();
  if (!body || !Number.isSafeInteger(body.expectedRevision) || body.expectedRevision < 1) return c.json({ error: 'Invalid revision' }, 400);
  const documents = validatePromptDocuments(body.documents);
  const results = await promptDatabase(c.env).batch([
    promptDatabase(c.env).prepare('INSERT INTO prompt_revisions (revision, source_json, created_by) SELECT revision + 1, ?, ? FROM prompt_registry WHERE id = 1 AND revision = ?').bind(JSON.stringify(documents), c.var.auth.uid, body.expectedRevision),
    promptDatabase(c.env).prepare('UPDATE prompt_registry SET draft_json = ?, revision = revision + 1, updated_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1 AND revision = ?').bind(JSON.stringify(documents), c.var.auth.uid, body.expectedRevision),
  ]);
  if (!results[1].meta.changes) return c.json({ error: 'Prompts changed. Reload before saving.' }, 409);
  return c.json({ revision: body.expectedRevision + 1, documents });
});
app.post('/admin/publish', async c => {
  const body = await c.req.json<{ expectedRevision: number }>();
  const row = await promptDatabase(c.env).withSession('first-primary').prepare('SELECT revision, draft_json FROM prompt_registry WHERE id = 1').first<{ revision: number; draft_json: string }>();
  if (!body || !row || row.revision !== body.expectedRevision) return c.json({ error: 'Prompts changed. Reload before publishing.' }, 409);
  const documents = validatePromptDocuments(JSON.parse(row.draft_json), true);
  const hash = await promptHash(documents);
  // Publish the complete immutable object before switching the authoritative head.
  await c.env.WORLD_DATA.put(`prompts:release:${hash}`, JSON.stringify(documents));
  const result = await promptDatabase(c.env).prepare('UPDATE prompt_registry SET published_revision = ?, published_hash = ?, published_at = CURRENT_TIMESTAMP WHERE id = 1 AND revision = ?').bind(row.revision, hash, row.revision).run();
  if (!result.meta.changes) return c.json({ error: 'Prompts changed during publication. Reload and publish again.' }, 409);
  return c.json({ revision: row.revision, hash });
});
app.get('/admin/history', async c => {
  const result = await promptDatabase(c.env).withSession('first-primary').prepare('SELECT revision, created_by, created_at FROM prompt_revisions ORDER BY revision DESC LIMIT 100').all();
  return c.json({ revisions: result.results });
});
app.get('/admin/history/:revision', async c => {
  const revision = Number(c.req.param('revision'));
  if (!Number.isSafeInteger(revision) || revision < 1) return c.json({ error: 'Invalid revision' }, 400);
  const row = await promptDatabase(c.env).withSession('first-primary').prepare('SELECT source_json FROM prompt_revisions WHERE revision = ?').bind(revision).first<{ source_json: string }>();
  if (!row) return c.json({ error: 'Revision not found' }, 404);
  return c.json({ documents: JSON.parse(row.source_json) });
});
app.onError((error, c) => {
  if (error instanceof HTTPException) return error.getResponse();
  if (error instanceof SyntaxError || error instanceof PromptValidationError) return c.json({ error: error.message }, 400);
  console.error('[prompts] request failed', { name: error.name });
  return c.json({ error: 'Prompt service unavailable' }, 503);
});
export default app;
