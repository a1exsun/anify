import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import initialDocuments from '../../prompts/initial-documents.json' with { type: 'json' };
import { promptHash, validatePromptDocuments } from '../../worker/prompt-contract.ts';

const update = (file: string) => readFileSync(new URL(`../../prompts/updates/${file}`, import.meta.url), 'utf8');
const currentDocuments = [
  ...initialDocuments.map(document => ['gm-adventure', 'adventure-image'].includes(document.id) ? { ...document, content: update(`${document.id}.md`) } : document),
  { id: 'campaign-zero', title: 'campaign-zero', category: 'gm', content: update('campaign-zero.md'), filePath: 'skills/anify-campaign-zero/SKILL.md', variables: [] },
  { id: 'engine.protocol.028', title: 'engine.protocol.028', category: 'engine', content: update('engine.protocol.028.md'), filePath: null, variables: [] },
];
export const promptDocuments = validatePromptDocuments(currentDocuments, true);
const initialPromptHash = await promptHash(promptDocuments);
export const promptValues = { [`prompts:release:${initialPromptHash}`]: JSON.stringify(promptDocuments) };

export function promptDatabaseFixture() {
  const sql = new DatabaseSync(':memory:');
  sql.exec("CREATE TABLE users (uid TEXT PRIMARY KEY, role TEXT); INSERT INTO users VALUES ('e2e-user','admin');");
  sql.exec(readFileSync(new URL('../../migrations/0006_prompt_registry.sql', import.meta.url), 'utf8'));
  // The historical D1 migration is immutable; tests publish the current authored bundle.
  sql.prepare('UPDATE prompt_registry SET draft_json = ?, published_hash = ? WHERE id = 1')
    .run(JSON.stringify(promptDocuments), initialPromptHash);
  sql.prepare('UPDATE prompt_revisions SET source_json = ? WHERE revision = 1')
    .run(JSON.stringify(promptDocuments));
  function prepare(query: string) {
    let args: Array<string | number | null> = [];
    const statement = {
      bind(...values: typeof args) { args = values; return statement; },
      async first(column?: string) { const row = sql.prepare(query).get(...args); return (column ? row?.[column] : row) ?? null; },
      async all() { return { success: true, results: sql.prepare(query).all(...args) }; },
      async run() { return { success: true, meta: { changes: Number(sql.prepare(query).run(...args).changes) } }; },
    };
    return statement;
  }
  const db = {
    prepare,
    withSession() { return db; },
    async batch(statements: Array<ReturnType<typeof prepare>>) {
      sql.exec('BEGIN');
      try { const results = []; for (const statement of statements) results.push(await statement.run()); sql.exec('COMMIT'); return results; }
      catch (error) { sql.exec('ROLLBACK'); throw error; }
    },
  };
  return db as unknown as D1Database;
}
