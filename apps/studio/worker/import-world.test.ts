/// <reference types="node" />
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkWorld } from '@anify/module-contract/check'
import { expect, it, onTestFinished } from 'vitest'
import { sampleWorld } from '../../../packages/module-contract/tests/sample.ts'
import { importWorldSql } from '../scripts/import-world.ts'
import { contentDb } from '../tests/fixtures/content-db.ts'

it('imports a world of the repository as a draft that can be published', () => {
  const folder = mkdtempSync(join(tmpdir(), 'anify-import-world-'))
  onTestFinished(() => rmSync(folder, { recursive: true }))
  const file = join(folder, 'world.json')
  writeFileSync(file, JSON.stringify(sampleWorld()))
  const { db } = contentDb('owner')
  db.exec(importWorldSql(file, 'owner'))
  expect(db.prepare('SELECT id, owner_uid, display_name, current_revision FROM worlds').all()).toEqual([
    { id: 'test-bay', owner_uid: 'owner', display_name: '试验湾', current_revision: 1 },
  ])
  const { source_json } = db.prepare('SELECT source_json FROM world_revisions').get() as { source_json: string }
  expect(checkWorld(JSON.parse(source_json), { publication: true })).toEqual([])
})
