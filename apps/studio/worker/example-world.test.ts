import { expect, it } from 'vitest'
import { importWorldSql } from '../scripts/import-world.ts'
import { contentDb } from '../tests/fixtures/content-db.ts'
import { validatePublishedWorldSource } from './content-contract.ts'

const file = new URL('../../../worlds/lantern-bay.json', import.meta.url)

it('imports the example world as a draft that can be published', () => {
  const { db } = contentDb('owner')
  db.exec(importWorldSql(file, 'owner'))
  expect(db.prepare('SELECT id, owner_uid, display_name, current_revision, published_revision FROM worlds').all()).toEqual([
    { id: 'lantern-bay', owner_uid: 'owner', display_name: '灯湾', current_revision: 1, published_revision: null },
  ])
  const { source_json } = db.prepare('SELECT source_json FROM world_revisions').get() as { source_json: string }
  expect(validatePublishedWorldSource(JSON.parse(source_json)).worldId).toBe('lantern-bay')
})
