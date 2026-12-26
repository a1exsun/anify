import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import currentDocuments from '../../prompts/documents.json' with { type: 'json' };
import { promptHash, validatePromptDocuments } from '../../worker/prompt-contract.ts';

export const promptDocuments = validatePromptDocuments(currentDocuments, true);
const promptsHash = await promptHash(promptDocuments);
export const promptValues = { [`prompts:release:${promptsHash}`]: JSON.stringify(promptDocuments) };

export function promptDatabaseFixture() {
  const sql = new DatabaseSync(':memory:');
  sql.exec("CREATE TABLE users (uid TEXT PRIMARY KEY, role TEXT); INSERT INTO users VALUES ('e2e-user','admin');");
  sql.exec(readFileSync(new URL('../../migrations/0006_prompt_registry.sql', import.meta.url), 'utf8'));
  // The historical D1 migration is immutable; tests publish the current documents.
  sql.prepare('UPDATE prompt_registry SET draft_json = ?, published_hash = ? WHERE id = 1')
    .run(JSON.stringify(promptDocuments), promptsHash);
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
