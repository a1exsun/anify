// Turns one revision of a backup into SQL that saves it as the newest draft. README.md describes the backup and the steps.
// node scripts/restore-sql.ts <backup.json> <world id | prompts> <revision> > restore.sql
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

type Row = {
  id?: string
  owner_uid?: string
  display_name?: string
  revision: number
  source_json: string
}

const quote = (text: string) => `'${text.replaceAll("'", "''")}'`

export function restoreSql(rows: Row[], target: string, revision: number) {
  const row = rows.find(
    (entry) => (entry.id ?? 'prompts') === target && entry.revision === revision
  )
  if (!row)
    throw new Error(`The backup has no revision ${revision} of ${target}.`)
  JSON.parse(row.source_json)
  // D1 refuses a statement above 100,000 bytes, and a character takes up to four.
  const parts = row.source_json.match(/.{1,20000}/gsu)!
  const text = `(SELECT group_concat(part, '') FROM (SELECT part FROM restore_parts ORDER BY n))`
  const save =
    target === 'prompts'
      ? [
          // A new database has the tables only. An empty hash means that nothing is published.
          `INSERT OR IGNORE INTO prompt_registry (id, revision, draft_json, published_revision, published_hash, updated_by) VALUES (1, 0, '[]', 0, '', 'restore')`,
          `INSERT INTO prompt_revisions (revision, source_json, created_by) SELECT revision + 1, ${text}, 'restore' FROM prompt_registry WHERE id = 1`,
          `UPDATE prompt_registry SET revision = revision + 1, draft_json = ${text}, updated_by = 'restore', updated_at = CURRENT_TIMESTAMP WHERE id = 1`,
        ]
      : [
          `INSERT INTO worlds (id, owner_uid, display_name) VALUES (${[row.id!, row.owner_uid!, row.display_name!].map(quote).join(', ')}) ON CONFLICT (id) DO NOTHING`,
          `INSERT INTO world_revisions (world_id, revision, source_json, created_by) SELECT id, current_revision + 1, ${text}, owner_uid FROM worlds WHERE id = ${quote(target)}`,
          `UPDATE worlds SET current_revision = current_revision + 1, display_name = ${quote(row.display_name!)}, updated_at = CURRENT_TIMESTAMP WHERE id = ${quote(target)}`,
        ]
  return [
    'DROP TABLE IF EXISTS restore_parts',
    'CREATE TABLE restore_parts (n INTEGER PRIMARY KEY, part TEXT NOT NULL)',
    ...parts.map(
      (part, n) => `INSERT INTO restore_parts VALUES (${n}, ${quote(part)})`
    ),
    ...save,
    'DROP TABLE restore_parts',
  ]
    .map((statement) => `${statement};\n`)
    .join('')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [file, target, revision] = process.argv.slice(2)
  if (!file || !target || !revision)
    throw new Error(
      'Usage: node scripts/restore-sql.ts <backup.json> <world id | prompts> <revision> > restore.sql'
    )
  const [{ results }] = JSON.parse(readFileSync(file, 'utf8')) as [
    { results: Row[] },
  ]
  process.stdout.write(restoreSql(results, target, Number(revision)))
}
