import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { restoreSql } from '../scripts/restore-sql.ts'
import { contentDb } from '../tests/fixtures/content-db.ts'

// Quotes, semicolons and line breaks are SQL, and a cut must not split 🐉 or break the size limit of D1.
const source_json = JSON.stringify({ text: '🐉'.repeat(20_000) + `it's; -- 龙\n`.repeat(9_000) })

it('saves a large backup as the newest draft of a world and of the prompts', () => {
  const { db } = contentDb()
  db.exec(readFileSync(new URL('../../engine/migrations/0006_prompt_registry.sql', import.meta.url), 'utf8'))
  const world = { id: 'w', owner_uid: 'u', display_name: `O'Neil`, revision: 7, source_json }
  const sql = restoreSql([{ ...world, revision: 6, source_json: '{}' }, world], 'w', 7)
  const prompts = restoreSql([{ revision: 3, source_json }], 'prompts', 3)
  for (const statement of (sql + prompts).split(';\n')) expect(Buffer.byteLength(statement)).toBeLessThan(100_000)

  expect(() => db.exec(sql)).toThrow(/FOREIGN KEY/)
  db.exec(`INSERT INTO users (uid, email) VALUES ('u', 'u@example.test')`)
  db.exec(sql)
  db.exec(sql)
  expect(db.prepare('SELECT display_name, current_revision, published_revision FROM worlds').all()).toEqual([
    { display_name: `O'Neil`, current_revision: 2, published_revision: null },
  ])
  expect(db.prepare('SELECT source_json FROM world_revisions').all()).toEqual([{ source_json }, { source_json }])

  db.exec(prompts)
  expect(db.prepare('SELECT revision, draft_json, published_revision, published_hash FROM prompt_registry').get()).toEqual({
    revision: 1, draft_json: source_json, published_revision: 0, published_hash: '',
  })
  db.exec(`UPDATE prompt_registry SET published_revision = 1, published_hash = 'live'`)
  db.exec(prompts)
  expect(db.prepare('SELECT revision, published_revision, published_hash FROM prompt_registry').get()).toEqual({
    revision: 2, published_revision: 1, published_hash: 'live',
  })
  expect(db.prepare('SELECT revision, source_json FROM prompt_revisions').all()).toEqual([1, 2].map((revision) => ({ revision, source_json })))
  expect(() => restoreSql([world], 'w', 8)).toThrow(/no revision 8 of w/)
})
