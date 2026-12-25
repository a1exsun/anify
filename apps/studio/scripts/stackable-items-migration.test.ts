import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { expect, it } from 'vitest'
import { createEmptyWorldSource } from '../worker/content-contract.ts'

function source(stackable: boolean) {
  const world = createEmptyWorldSource('test-world', 'Test')
  for (const locale of ['zh', 'en'] as const) {
    world.locales[locale].metadata.items = [{ id: 'potion', stackable }]
  }
  return world
}

it('persists one-way stacking across revisions, deletion and direct database writes', () => {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec(
      readFileSync(
        new URL('../migrations/0001_content_source.sql', import.meta.url),
        'utf8'
      )
    )
    db.exec(
      "INSERT INTO users(uid,email) VALUES('tester','test@example.com'); INSERT INTO worlds(id,owner_uid,display_name,current_revision) VALUES('test-world','tester','Test',1)"
    )
    const insert = db.prepare(
      "INSERT INTO world_revisions(world_id,revision,source_json,created_by) VALUES('test-world',?,?,'tester')"
    )
    insert.run(1, JSON.stringify(source(true)))
    db.exec(
      readFileSync(
        new URL('../migrations/0004_stackable_items.sql', import.meta.url),
        'utf8'
      )
    )
    expect(
      db.prepare('SELECT item_id FROM world_stackable_items').all()
    ).toEqual([{ item_id: 'potion' }])
    expect(() => insert.run(2, JSON.stringify(source(false)))).toThrow(
      /cannot be disabled/
    )
    insert.run(2, JSON.stringify(createEmptyWorldSource('test-world', 'Test')))
    expect(() => insert.run(3, JSON.stringify(source(false)))).toThrow(
      /cannot be disabled/
    )
    insert.run(3, JSON.stringify(source(true)))
    const enabled = source(true)
    for (const locale of ['zh', 'en'] as const) {
      ;(
        enabled.locales[locale].metadata.items as {
          id: string
          stackable: boolean
        }[]
      ).push({ id: 'new-item', stackable: true })
    }
    insert.run(4, JSON.stringify(enabled))
    expect(
      db
        .prepare('SELECT item_id FROM world_stackable_items ORDER BY item_id')
        .all()
    ).toEqual([{ item_id: 'new-item' }, { item_id: 'potion' }])
  } finally {
    db.close()
  }
})
