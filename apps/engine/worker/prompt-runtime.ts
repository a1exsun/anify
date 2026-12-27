import repositoryDocuments from '../prompts/documents.json' with { type: 'json' };
import { getKvText } from './kv-read.ts';
import { personaDocument, promptHash, renderPrompt, validatePromptDocuments, type PromptBundle, type PromptDocument } from './prompt-contract.ts';

const PREFIX = '@anify-prompt:';
export function promptRef(id: string, variables: Record<string, string> = {}): string {
  return PREFIX + JSON.stringify({ id, variables });
}

// Cloudflare runs this when a version is uploaded, so a broken document stops the deployment.
const DOCUMENTS = validatePromptDocuments(repositoryDocuments);
const isPlaceholder = ({ content }: PromptDocument) => content.startsWith('Placeholder.');

/** The documents of this repository. Without its private text, a placeholder is left out rather than sent to a model. */
export async function loadPrompts(env: Env): Promise<PromptBundle> {
  const secret = await getKvText(env.WORLD_DATA, 'prompts:private');
  const documents = (secret === null ? DOCUMENTS : withPrivateTexts(secret)).filter((document) => !isPlaceholder(document));
  return { hash: await promptHash(documents), documents };
}

function withPrivateTexts(json: string): PromptDocument[] {
  try {
    const texts = new Map(Object.entries(JSON.parse(json) as Record<string, string>));
    if ([...texts.keys()].some((id) => !DOCUMENTS.some((document) => document.id === id && isPlaceholder(document)))) throw new Error('Unknown ID.');
    return validatePromptDocuments(DOCUMENTS.map((document) => texts.has(document.id) ? { ...document, content: texts.get(document.id) } : document));
  } catch {
    // The reason may quote the text, and callers log it.
    throw new Error('The private prompts in WORLD_DATA are invalid.');
  }
}

const PERSONA_PATH = /^\/api\/v1\/personas\/([^/]+)$/;

/** What Shell reads: the persona of one character, or 404 where nobody has this ID, and the whole bundle on every other path. */
export async function publishedResponse(request: Request, env: Env): Promise<Response> {
  const [, characterId] = PERSONA_PATH.exec(new URL(request.url).pathname) ?? [];
  if (!characterId) return publishedPromptsResponse(request, env);
  const persona = personaDocument((await loadPrompts(env)).documents, characterId);
  return new Response(persona?.content ?? null, { status: persona ? 200 : 404, headers: { 'Cache-Control': 'private, no-store' } });
}

/** The whole bundle, or 304 while the caller has the current one. */
async function publishedPromptsResponse(request: Request, env: Env): Promise<Response> {
  const bundle = await loadPrompts(env);
  const headers = { 'Cache-Control': 'private, no-store', ETag: `"${bundle.hash}"` };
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
