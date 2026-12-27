export type PromptDocument = {
  id: string;
  title: string;
  category: 'host' | 'gm' | 'character' | 'media' | 'engine';
  content: string;
  filePath: string | null;
  variables: string[];
};
export type PromptBundle = { hash: string; documents: PromptDocument[] };

const REQUIRED_FILES: Record<string, string> = {
  "adventure-image": "skills/anify-adventure-image/SKILL.md",
  "adventure-video": "skills/anify-adventure-video/SKILL.md",
  "prologue": "skills/anify-prologue/SKILL.md",
  "character.chat": "skills/anify-character-chat/SKILL.md",
  "gm-adventure": "skills/anify-gm-adventure/SKILL.md",
  "gm.reference.authentication": "skills/anify-gm-adventure/references/authentication.md",
  "gm.reference.d20-mcp-contract": "skills/anify-gm-adventure/references/d20-mcp-contract.md",
  "gm.reference.engine-gameplay-commands": "skills/anify-gm-adventure/references/engine-gameplay-commands.md",
  "gm.reference.memory-and-consistency": "skills/anify-gm-adventure/references/memory-and-consistency.md",
  "gm.reference.orchestration": "skills/anify-gm-adventure/references/orchestration.md",
  "installer": "plugins/anify-installer/skills/anify-installer/SKILL.md"
};

// Runtime slots are code contracts. Their wording is in prompts/documents.json.
const REQUIRED_PROMPTS: Record<string, string[]> = {
  'host.base': [], 'host.adult': [], 'host.skill': ['skill'],
  'host.turn': ['characters', 'operationId'], 'host.persona': ['character', 'persona'], 'host.gm': ['threadId'], 'host.revision': ['revision'],
  'gm-adventure': [], 'prologue': [], 'character.chat': [], 'adventure-image': [], 'adventure-video': [],
  'installer': [],
  'engine.prompts.tool': [],
  ...Object.fromEntries(Array.from({ length: 29 }, (_, i) => [`engine.protocol.${String(i + 1).padStart(3, '0')}`, []])),
  ...Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`engine.media.${String(i + 1).padStart(3, '0')}`, i === 2 ? ['kind'] : []])),
  ...Object.fromEntries(['success', 'failure', 'critical_success', 'critical_failure'].map(key => [`engine.rule.${key}`, ['actionKind']])),
};

export function validatePromptDocuments(value: unknown): PromptDocument[] {
  if (!Array.isArray(value) || value.length > 200) throw new Error('Expected at most 200 prompt documents.');
  if (new TextEncoder().encode(JSON.stringify(value)).byteLength > 512_000) throw new Error('Prompt bundle is too large.');
  const ids = new Set<string>(), paths = new Set<string>(), runtimePaths = new Set<string>();
  const documents = value.map((item: unknown) => {
    if (!item || typeof item !== 'object') throw new Error('Invalid prompt document.');
    const d = item as Record<string, unknown>;
    if (typeof d.id !== 'string' || !/^[a-z][a-z0-9._-]{0,99}$/.test(d.id) || ids.has(d.id)) throw new Error('Invalid or duplicate prompt ID.');
    ids.add(d.id);
    if (typeof d.title !== 'string' || !d.title.trim() || d.title.length > 160) throw new Error(`${d.id}: title is required.`);
    if (!['host', 'gm', 'character', 'media', 'engine'].includes(String(d.category))) throw new Error(`${d.id}: invalid category.`);
    if (typeof d.content !== 'string' || d.content.length > 64_000 || !d.content.trim()) throw new Error(`${d.id}: invalid content.`);
    if (d.filePath !== null && (typeof d.filePath !== 'string' || !/^(?:skills|plugins)\/[a-zA-Z0-9_./-]+\.md$/.test(d.filePath) || d.filePath.split('/').some(part => !part || part === '.' || part === '..') || paths.has(d.filePath))) throw new Error(`${d.id}: invalid or duplicate file path.`);
    if (typeof d.filePath === 'string') {
      paths.add(d.filePath);
      const runtimePath = d.filePath.match(/(?:^|\/)skills\/(.+)$/)?.[1];
      if (!runtimePath || runtimePaths.has(runtimePath)) throw new Error(`${d.id}: invalid or duplicate runtime skill path.`);
      runtimePaths.add(runtimePath);
    }
    if (Object.hasOwn(REQUIRED_FILES, d.id) && d.filePath !== REQUIRED_FILES[d.id]) throw new Error(`${d.id}: runtime file path cannot be changed.`);
    if (!Array.isArray(d.variables) || d.variables.some(v => typeof v !== 'string' || !/^[a-zA-Z][a-zA-Z0-9]*$/.test(v)) || new Set(d.variables).size !== d.variables.length) throw new Error(`${d.id}: invalid template variables.`);
    const variables = d.variables as string[];
    for (const match of d.content.matchAll(/\{\{([^{}]+)\}\}/g)) if (!variables.includes(match[1])) throw new Error(`${d.id}: unknown variable ${match[1]}.`);
    if (Object.hasOwn(REQUIRED_PROMPTS, d.id) && JSON.stringify([...variables].sort()) !== JSON.stringify([...REQUIRED_PROMPTS[d.id]].sort())) throw new Error(`${d.id}: runtime variables cannot be changed.`);
    return { id: d.id, title: d.title.trim(), category: d.category as PromptDocument['category'], content: d.content, filePath: d.filePath as string | null, variables };
  });
  for (const id of new Set([...Object.keys(REQUIRED_PROMPTS), ...Object.keys(REQUIRED_FILES)])) if (!ids.has(id)) throw new Error(`Required prompt missing: ${id}`);
  for (const d of documents) {
    if (!d.filePath) continue;
    if (d.filePath.endsWith('/SKILL.md') && !/^---\r?\nname: [a-z][a-z0-9-]*\r?\ndescription: [\s\S]+?\r?\n---/u.test(d.content)) throw new Error(`${d.id}: invalid skill frontmatter.`);
    if (d.filePath.endsWith('/SKILL.md')) {
      const expectedName = d.filePath.split('/').at(-2);
      if (!d.content.startsWith(`---\nname: ${expectedName}\n`)) throw new Error(`${d.id}: skill name must match its directory.`);
    }
    // No reader can open files, so another document is named by the ID that anify_prompt_get takes.
    const path = d.content.match(/\]\((?!https?:\/\/)[^)]*\)|[\w./-]*\/[\w-]+\.md\b/)?.[0];
    if (path) throw new Error(`${d.id}: name the document by its ID instead of ${path}.`);
  }
  return documents.sort((a, b) => a.id.localeCompare(b.id));
}

// shortcut: the personas are prompts of Engine, until characters are modules. Nothing else knows where they come from.
export function personaDocument(documents: PromptDocument[], characterId: string): PromptDocument | undefined {
  return documents.find(({ id }) => id === `persona.${characterId}`);
}

/** The instruction files and the personas. Everything else is for hosts and tools. */
export const isReadable = ({ id, filePath }: PromptDocument) => filePath !== null || id.startsWith('persona.');

export function renderPrompt(documents: PromptDocument[], id: string, variables: Record<string, string> = {}): string {
  const document = documents.find(d => d.id === id);
  if (!document) throw new Error(`Prompt missing: ${id}`);
  return document.content.replace(/\{\{([^{}]+)\}\}/g, (_, key: string) => {
    if (!document.variables.includes(key) || !Object.hasOwn(variables, key)) throw new Error(`Missing variable ${id}.${key}`);
    return variables[key];
  });
}

export async function promptHash(documents: PromptDocument[]): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(documents)));
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
}
