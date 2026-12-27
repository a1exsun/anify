// Turns one revision of a backup into SQL that saves it as the newest draft. README.md describes the backup and the steps.
// node scripts/restore-sql.ts <backup.json> <world id> <revision> > restore.sql
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

type Row = {
  id: string
  owner_uid: string
  display_name: string
  revision: number
  source_json: string
}

const quote = (text: string) => `'${text.replaceAll("'", "''")}'`

export function restoreSql(rows: Row[], worldId: string, revision: number) {
  const row = rows.find(
    (entry) => entry.id === worldId && entry.revision === revision
  )
  if (!row)
    throw new Error(`The backup has no revision ${revision} of ${worldId}.`)
  JSON.parse(row.source_json)
  // D1 refuses a statement above 100,000 bytes, and a character takes up to four.
  const parts = row.source_json.match(/.{1,20000}/gsu)!
  const text = `(SELECT group_concat(part, '') FROM (SELECT part FROM restore_parts ORDER BY n))`
  return [
    'DROP TABLE IF EXISTS restore_parts',
    'CREATE TABLE restore_parts (n INTEGER PRIMARY KEY, part TEXT NOT NULL)',
    ...parts.map(
      (part, n) => `INSERT INTO restore_parts VALUES (${n}, ${quote(part)})`
    ),
    `INSERT INTO worlds (id, owner_uid, display_name) VALUES (${[row.id, row.owner_uid, row.display_name].map(quote).join(', ')}) ON CONFLICT (id) DO NOTHING`,
    `INSERT INTO world_revisions (world_id, revision, source_json, created_by) SELECT id, current_revision + 1, ${text}, owner_uid FROM worlds WHERE id = ${quote(worldId)}`,
    `UPDATE worlds SET current_revision = current_revision + 1, display_name = ${quote(row.display_name)}, updated_at = CURRENT_TIMESTAMP WHERE id = ${quote(worldId)}`,
    'DROP TABLE restore_parts',
  ]
    .map((statement) => `${statement};\n`)
    .join('')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [file, worldId, revision] = process.argv.slice(2)
  if (!file || !worldId || !revision)
    throw new Error(
      'Usage: node scripts/restore-sql.ts <backup.json> <world id> <revision> > restore.sql'
    )
  const [{ results }] = JSON.parse(readFileSync(file, 'utf8')) as [
    { results: Row[] },
  ]
  process.stdout.write(restoreSql(results, worldId, Number(revision)))
}
