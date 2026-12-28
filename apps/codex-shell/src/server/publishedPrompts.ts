import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { PERSONAS_PATH, PROMPTS_PATH } from "../shared/enginePaths.js";

type PromptDocument = { id: string; title: string; category: string; content: string; filePath: string | null; variables: string[] };
export type PromptBundle = { hash: string; documents: PromptDocument[] };
/** `personas` holds the text of each character of the run whom Engine knows, by ID. `adult` says whether there is any and the authors of all of them opened them for R18. */
export type RuntimePrompts = { bundle: PromptBundle; root: string; personas: Record<string, string>; adult: boolean };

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

  async load(characters: string[], signal: AbortSignal): Promise<RuntimePrompts> {
    const [published, personas] = await Promise.all([this.loadBundle(signal), Promise.all(characters.map(async (id) => [id, await this.loadPersona(id, signal)] as const))]);
    return {
      ...published,
      personas: Object.fromEntries(personas.flatMap(([id, persona]) => persona ? [[id, persona.text]] : [])),
      adult: personas.length > 0 && personas.every(([, persona]) => persona?.adult),
    };
  }

  private async loadPersona(characterId: string, signal: AbortSignal): Promise<{ text: string; adult: boolean } | null> {
    const response = await fetch(new URL(`.${PERSONAS_PATH}${characterId}`, this.engineMcpUrl), { signal });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Persona of ${characterId} unavailable (${response.status}).`);
    return { text: await response.text(), adult: response.headers.get("x-anify-adult") === "true" };
  }

  private async loadBundle(signal: AbortSignal): Promise<Pick<RuntimePrompts, "bundle" | "root">> {
    const response = await fetch(new URL(`.${PROMPTS_PATH}`, this.engineMcpUrl), {
      headers: this.cached ? { 'if-none-match': `"${this.cached.hash}"` } : {}, signal,
    });
    if (response.status !== 304) {
      if (!response.ok) throw new Error(`Published prompts unavailable (${response.status}).`);
      const bytes = Number(response.headers.get('content-length'));
      if (bytes > 600_000) throw new Error('Prompt bundle is too large.');
      const text = await response.text();
      if (Buffer.byteLength(text) > 600_000) throw new Error('Prompt bundle is too large.');
      const bundle = JSON.parse(text) as PromptBundle;
      if (!/^[a-f0-9]{64}$/.test(bundle.hash) || !Array.isArray(bundle.documents)) throw new Error('Invalid prompt bundle.');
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
          if (!/^(?:skills|plugins)\/[a-zA-Z0-9_./-]+\.md$/.test(doc.filePath) || doc.filePath.split('/').some(part => !part || part === '.' || part === '..')) throw new Error('Invalid prompt file path.');
          const suffix = doc.filePath.startsWith('skills/') ? doc.filePath.slice(7) : doc.filePath.split('/skills/')[1];
          if (!suffix) throw new Error('Prompt files must belong to a skill.');
          const paths = [`.agents/skills/${suffix}`];
          for (const path of paths) {
            const target = resolve(temporary, path);
            await mkdir(dirname(target), { recursive: true });
            await writeFile(target, doc.content);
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

/** The one skill of a turn: the workflow of the GM or of a character chat, or the skill with which a player begins a message to the GM. */
export function promptSkill({ bundle, root }: Pick<RuntimePrompts, "bundle" | "root">, gm: boolean, named?: string) {
  const doc = bundle.documents.find(({ id, filePath, content }) => named
    ? filePath?.startsWith("skills/") && content.startsWith(`---\nname: ${named}\n`)
    : id === (gm ? "gm-adventure" : "character.chat"));
  if (!doc?.filePath) throw new Error(`Published skill unavailable: ${named ?? (gm ? "gm-adventure" : "character.chat")}`);
  return { name: doc.filePath.split("/").at(-2)!, path: join(root, ".agents", doc.filePath), content: doc.content };
}
