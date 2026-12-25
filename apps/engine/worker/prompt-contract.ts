export class PromptValidationError extends Error {}
export type PromptDocument = {
  id: string;
  title: string;
  category: 'host' | 'gm' | 'character' | 'media' | 'engine';
  content: string;
  filePath: string | null;
  variables: string[];
};
export type PromptBundle = { revision: number; hash: string; documents: PromptDocument[] };

const REQUIRED_FILES: Record<string, string> = {
  "adventure-image": "skills/anify-adventure-image/SKILL.md",
  "adventure-video": "skills/anify-adventure-video/SKILL.md",
  "campaign-zero": "skills/anify-campaign-zero/SKILL.md",
  "character.chat": "shared/anify-character/skills/anify-character-chat/SKILL.md",
  "gm-adventure": "skills/anify-gm-adventure/SKILL.md",
  "gm.reference.authentication": "skills/anify-gm-adventure/references/authentication.md",
  "gm.reference.d20-mcp-contract": "skills/anify-gm-adventure/references/d20-mcp-contract.md",
  "gm.reference.engine-gameplay-commands": "skills/anify-gm-adventure/references/engine-gameplay-commands.md",
  "gm.reference.memory-and-consistency": "skills/anify-gm-adventure/references/memory-and-consistency.md",
  "gm.reference.orchestration": "skills/anify-gm-adventure/references/orchestration.md",
  "installer": "plugins/anify-installer/skills/anify-installer/SKILL.md",
  "persona.lynn": "plugins/anify-lynn/skills/anify-lynn-persona/SKILL.md",
  "persona.lyra": "plugins/anify-lyra/skills/anify-lyra-persona/SKILL.md",
  "persona.thera": "plugins/anify-thera/skills/anify-thera-persona/SKILL.md"
};

// Runtime slots are code contracts. Their wording is maintained in Studio.
const REQUIRED_PROMPTS: Record<string, string[]> = {
  'host.base': [], 'host.adult': [], 'host.skill': ['skill'],
  'host.turn': ['plugins', 'operationId'], 'host.gm': ['threadId'], 'host.revision': ['revision'],
  'gm-adventure': [], 'campaign-zero': [], 'character.chat': [], 'adventure-image': [], 'adventure-video': [],
  'persona.lynn': [], 'persona.lyra': [], 'persona.thera': [], 'installer': [],
  'engine.prompts.tool': [],
  ...Object.fromEntries(Array.from({ length: 28 }, (_, i) => [`engine.protocol.${String(i + 1).padStart(3, '0')}`, []])),
  ...Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`engine.media.${String(i + 1).padStart(3, '0')}`, i === 2 ? ['kind'] : []])),
  ...Object.fromEntries(['success', 'failure', 'critical_success', 'critical_failure'].map(key => [`engine.rule.${key}`, ['actionKind']])),
};

export function validatePromptDocuments(value: unknown, publishing = false): PromptDocument[] {
  if (!Array.isArray(value) || value.length > 200) throw new PromptValidationError('Expected at most 200 prompt documents.');
  if (new TextEncoder().encode(JSON.stringify(value)).byteLength > 512_000) throw new PromptValidationError('Prompt bundle is too large.');
  const ids = new Set<string>(), paths = new Set<string>(), runtimePaths = new Set<string>();
  const documents = value.map((item: unknown) => {
    if (!item || typeof item !== 'object') throw new PromptValidationError('Invalid prompt document.');
    const d = item as Record<string, unknown>;
    if (typeof d.id !== 'string' || !/^[a-z][a-z0-9._-]{0,99}$/.test(d.id) || ids.has(d.id)) throw new PromptValidationError('Invalid or duplicate prompt ID.');
    ids.add(d.id);
    if (typeof d.title !== 'string' || !d.title.trim() || d.title.length > 160) throw new PromptValidationError(`${d.id}: title is required.`);
    if (!['host', 'gm', 'character', 'media', 'engine'].includes(String(d.category))) throw new PromptValidationError(`${d.id}: invalid category.`);
    if (typeof d.content !== 'string' || d.content.length > 64_000 || (publishing && !d.content.trim())) throw new PromptValidationError(`${d.id}: invalid content.`);
    if (d.filePath !== null && (typeof d.filePath !== 'string' || !/^(?:skills|shared|plugins)\/[a-zA-Z0-9_./-]+\.md$/.test(d.filePath) || d.filePath.split('/').some(part => !part || part === '.' || part === '..') || paths.has(d.filePath))) throw new PromptValidationError(`${d.id}: invalid or duplicate file path.`);
    if (typeof d.filePath === 'string') {
      paths.add(d.filePath);
      const runtimePath = d.filePath.match(/(?:^|\/)skills\/(.+)$/)?.[1];
      if (!runtimePath || runtimePaths.has(runtimePath)) throw new PromptValidationError(`${d.id}: invalid or duplicate runtime skill path.`);
      runtimePaths.add(runtimePath);
    }
    if (publishing && Object.hasOwn(REQUIRED_FILES, d.id) && d.filePath !== REQUIRED_FILES[d.id]) throw new PromptValidationError(`${d.id}: runtime file path cannot be changed.`);
    if (!Array.isArray(d.variables) || d.variables.some(v => typeof v !== 'string' || !/^[a-zA-Z][a-zA-Z0-9]*$/.test(v)) || new Set(d.variables).size !== d.variables.length) throw new PromptValidationError(`${d.id}: invalid template variables.`);
    const variables = d.variables as string[];
    for (const match of d.content.matchAll(/\{\{([^{}]+)\}\}/g)) if (!variables.includes(match[1])) throw new PromptValidationError(`${d.id}: unknown variable ${match[1]}.`);
    if (publishing && Object.hasOwn(REQUIRED_PROMPTS, d.id) && JSON.stringify([...variables].sort()) !== JSON.stringify([...REQUIRED_PROMPTS[d.id]].sort())) throw new PromptValidationError(`${d.id}: runtime variables cannot be changed.`);
    return { id: d.id, title: d.title.trim(), category: d.category as PromptDocument['category'], content: d.content, filePath: d.filePath as string | null, variables };
  });
  if (publishing) {
    for (const id of new Set([...Object.keys(REQUIRED_PROMPTS), ...Object.keys(REQUIRED_FILES)])) if (!ids.has(id)) throw new PromptValidationError(`Required prompt missing: ${id}`);
    for (const d of documents) {
      if (!d.filePath) continue;
      if (d.filePath.endsWith('/SKILL.md') && !/^---\r?\nname: [a-z][a-z0-9-]*\r?\ndescription: [\s\S]+?\r?\n---/u.test(d.content)) throw new PromptValidationError(`${d.id}: invalid skill frontmatter.`);
      if (d.filePath.endsWith('/SKILL.md')) {
        const expectedName = d.filePath.split('/').at(-2);
        if (!d.content.startsWith(`---\nname: ${expectedName}\n`)) throw new PromptValidationError(`${d.id}: skill name must match its directory.`);
      }
      for (const match of d.content.matchAll(/\]\(([^\s)]+\.md)\)/g)) {
        const parts = d.filePath.split('/').slice(0, -1);
        for (const part of match[1].split('/')) { if (part === '..') parts.pop(); else if (part !== '.') parts.push(part); }
        if (!paths.has(parts.join('/'))) throw new PromptValidationError(`${d.id}: missing reference ${match[1]}.`);
      }
    }
  }
  return documents.sort((a, b) => a.id.localeCompare(b.id));
}

export function renderPrompt(documents: PromptDocument[], id: string, variables: Record<string, string> = {}): string {
  const document = documents.find(d => d.id === id);
  if (!document) throw new PromptValidationError(`Published prompt missing: ${id}`);
  return document.content.replace(/\{\{([^{}]+)\}\}/g, (_, key: string) => {
    if (!document.variables.includes(key) || !Object.hasOwn(variables, key)) throw new PromptValidationError(`Missing variable ${id}.${key}`);
    return variables[key];
  });
}

export async function promptHash(documents: PromptDocument[]): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(documents)));
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
}
