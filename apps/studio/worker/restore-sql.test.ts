import { expect, it } from 'vitest'
import { restoreSql } from '../scripts/restore-sql.ts'
import { contentDb } from '../tests/fixtures/content-db.ts'

// Quotes, semicolons and line breaks are SQL, and a cut must not split 🐉 or break the size limit of D1.
const source_json = JSON.stringify({ text: '🐉'.repeat(20_000) + `it's; -- 龙\n`.repeat(9_000) })

it('saves a large backup as the newest draft of a world', () => {
  const { db } = contentDb()
  const world = { id: 'w', owner_uid: 'u', display_name: `O'Neil`, revision: 7, source_json }
  const sql = restoreSql([{ ...world, revision: 6, source_json: '{}' }, world], 'w', 7)
  for (const statement of sql.split(';\n')) expect(Buffer.byteLength(statement)).toBeLessThan(100_000)

  expect(() => db.exec(sql)).toThrow(/FOREIGN KEY/)
  db.exec(`INSERT INTO users (uid, email) VALUES ('u', 'u@example.test')`)
  db.exec(sql)
  db.exec(sql)
  expect(db.prepare('SELECT display_name, current_revision FROM worlds').all()).toEqual([
    { display_name: `O'Neil`, current_revision: 2 },
  ])
  expect(db.prepare('SELECT source_json FROM world_revisions').all()).toEqual([{ source_json }, { source_json }])

  expect(() => restoreSql([world], 'w', 8)).toThrow(/no revision 8 of w/)
})
