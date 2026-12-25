import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

type PromptDocument = { id: string; title: string; category: string; content: string; filePath: string | null; variables: string[] };
export type PromptBundle = { revision: number; hash: string; documents: PromptDocument[] };
export type RuntimePrompts = { bundle: PromptBundle; root: string };

export function renderPrompt(bundle: PromptBundle, id: string, variables: Record<string, string> = {}): string {
  const doc = bundle.documents.find(item => item.id === id);
  if (!doc) throw new Error(`Published prompt missing: ${id}`);
  return doc.content.replace(/\{\{([^{}]+)\}\}/g, (_, key: string) => {
    if (!doc.variables.includes(key) || !Object.hasOwn(variables, key)) throw new Error(`Missing prompt variable: ${id}.${key}`);
    return variables[key]!;
  });
}

export class PublishedPrompts {
  private cached: PromptBundle | undefined;
  constructor(private readonly engineMcpUrl: string, private readonly codexHome: string) {}

  async load(token: string, signal: AbortSignal): Promise<RuntimePrompts> {
    const response = await fetch(new URL('/api/v1/prompts/latest', this.engineMcpUrl), {
      headers: { authorization: `Bearer ${token}`, ...(this.cached ? { 'if-none-match': `"${this.cached.revision}-${this.cached.hash}"` } : {}) }, signal,
    });
    if (response.status !== 304) {
      if (!response.ok) throw new Error(`Published prompts unavailable (${response.status}).`);
      const bytes = Number(response.headers.get('content-length'));
      if (bytes > 600_000) throw new Error('Prompt bundle is too large.');
      const text = await response.text();
      if (Buffer.byteLength(text) > 600_000) throw new Error('Prompt bundle is too large.');
      const bundle = JSON.parse(text) as PromptBundle;
      if (!Number.isSafeInteger(bundle.revision) || !/^[a-f0-9]{64}$/.test(bundle.hash) || !Array.isArray(bundle.documents)) throw new Error('Invalid prompt bundle.');
      if (createHash('sha256').update(JSON.stringify(bundle.documents)).digest('hex') !== bundle.hash) throw new Error('Prompt bundle hash mismatch.');
      this.cached = bundle;
    }
    if (!this.cached) throw new Error('Missing published prompt bundle.');
    const bundle = this.cached;
    const cache = join(this.codexHome, 'anify-prompts');
    const root = join(cache, bundle.hash);
    if (await readFile(join(root, '.complete'), 'utf8').catch(() => '') !== bundle.hash) {
      await mkdir(cache, { recursive: true });
      const temporary = await mkdtemp(join(cache, '.loading-'));
      try {
        for (const doc of bundle.documents) {
          if (!doc.filePath) continue;
          if (!/^(?:skills|shared|plugins)\/[a-zA-Z0-9_./-]+\.md$/.test(doc.filePath) || doc.filePath.split('/').some(part => !part || part === '.' || part === '..')) throw new Error('Invalid prompt file path.');
          const suffix = doc.filePath.startsWith('skills/') ? doc.filePath.slice(7) : doc.filePath.split('/skills/')[1];
          if (!suffix) throw new Error('Prompt files must belong to a skill.');
          const paths = [`.agents/skills/${suffix}`];
          for (const path of paths) {
            const target = resolve(temporary, path);
            await mkdir(dirname(target), { recursive: true });
            await writeFile(target, doc.content, { mode: 0o400 });
          }
        }
        await writeFile(join(temporary, '.complete'), bundle.hash);
        await rename(temporary, root).catch(async error => {
          if (await readFile(join(root, '.complete'), 'utf8').catch(() => '') !== bundle.hash) throw error;
        });
      } finally { await rm(temporary, { recursive: true, force: true }); }
    }
    return { bundle, root };
  }
}

export function selectedPromptSkills(prompts: RuntimePrompts, selectors: string[], plugins: string[]) {
  const files = prompts.bundle.documents.filter(d => d.filePath?.endsWith('/SKILL.md'));
  const skills = selectors.map(selector => {
    const colon = selector.indexOf(':');
    const name = colon < 0 ? selector : selector.slice(colon + 1);
    const plugin = colon < 0 ? plugins.find(id => id === 'anify-gm') ?? plugins[0] : selector.slice(0, colon);
    const doc = files.find(d => d.content.startsWith(`---\nname: ${name}\n`) && (d.id === 'character.chat' || (plugin === 'anify-gm' ? d.filePath!.startsWith('skills/') : d.filePath!.startsWith(`plugins/${plugin}/`))));
    if (!plugin || !plugins.includes(plugin) || !doc?.filePath) throw new Error(`Published skill unavailable: ${selector}`);
    const suffix = doc.filePath.startsWith('skills/') ? doc.filePath.slice(7) : doc.filePath.split('/skills/')[1]!;
    return { name, path: join(prompts.root, '.agents/skills', suffix) };
  });
  return [...new Map(skills.map(skill => [skill.path, skill])).values()];
}
