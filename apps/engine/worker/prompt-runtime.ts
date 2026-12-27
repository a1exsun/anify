import { promptHash, renderPrompt, type PromptBundle } from './prompt-contract.ts';

const PREFIX = '@anify-prompt:';
export function promptRef(id: string, variables: Record<string, string> = {}): string {
  return PREFIX + JSON.stringify({ id, variables });
}

export function promptDatabase(env: Env): D1Database {
  if (!env.PROMPT_DB) throw new Error('Prompt database is not configured.');
  return env.PROMPT_DB;
}

export async function loadLatestPrompts(env: Env): Promise<PromptBundle> {
  // Read the authority each request; no TTL can keep an old release active.
  const head = await promptDatabase(env).withSession('first-primary').prepare(
    'SELECT published_revision AS revision, published_hash AS hash FROM prompt_registry WHERE id = 1',
  ).first<{ revision: number; hash: string }>();
  if (!head?.hash) throw new Error('Prompts have not been published.');
  const raw = await env.WORLD_DATA.get(`prompts:release:${head.hash}`);
  if (!raw) throw new Error('Published prompts are not available yet.');
  const documents = JSON.parse(raw) as PromptBundle['documents'];
  if (await promptHash(documents) !== head.hash) throw new Error('Published prompt hash mismatch.');
  return { ...head, documents };
}

/** The whole bundle, or 304 while the caller has the current one. */
export async function publishedPromptsResponse(request: Request, env: Env): Promise<Response> {
  const bundle = await loadLatestPrompts(env);
  const headers = { 'Cache-Control': 'private, no-store', ETag: `"${bundle.revision}-${bundle.hash}"` };
  if (request.headers.get('If-None-Match') === headers.ETag) return new Response(null, { status: 304, headers });
  return Response.json(bundle, { headers });
}

export function resolvePromptReferences(value: Record<string, unknown>, bundle: PromptBundle): Record<string, unknown> {
  function resolve(item: unknown): unknown {
    // Results also carry words of players, which must not name any other prompt.
    if (typeof item === 'string' && item.startsWith(`${PREFIX}{"id":"engine.`)) {
      const { id, variables } = JSON.parse(item.slice(PREFIX.length)) as { id: string; variables: Record<string, string> };
      return renderPrompt(bundle.documents, id, variables);
    }
    if (Array.isArray(item)) return item.map(resolve);
    if (item && typeof item === 'object') return Object.fromEntries(Object.entries(item).map(([key, child]) => [key, resolve(child)]));
    return item;
  }
  return resolve(value) as Record<string, unknown>;
}

export function remotePromptDocuments(bundle: PromptBundle, ids: string[]) {
  return bundle.documents.filter(d => ids.includes(d.id)).map(d => ({ ...d,
    content: d.content.replace(/\[([^\]]+)\]\(([^\s)]+\.md)\)/g, (original, label: string, link: string) => {
      if (!d.filePath) return original;
      const parts = d.filePath.split('/').slice(0, -1);
      for (const part of link.split('/')) { if (part === '..') parts.pop(); else if (part !== '.') parts.push(part); }
      const target = bundle.documents.find(item => item.filePath === parts.join('/'));
      return target ? `${label} (read through anify_prompt_get with ids: ["${target.id}"])` : original;
    }),
  }));
}
