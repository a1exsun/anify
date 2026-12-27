// Turns a world file into SQL that saves it as the newest draft of that world.
// node scripts/import-world.ts <world.json> <your uid in Studio> > import.sql
import { readFileSync } from 'node:fs'
import {
  localizedWorldName,
  validateWorldSource,
} from '../worker/content-contract.ts'
import { restoreSql } from './restore-sql.ts'

/** `ownerUid` must be a user of Studio. An existing world keeps its owner. */
export function importWorldSql(file: string | URL, ownerUid: string): string {
  const source = validateWorldSource(JSON.parse(readFileSync(file, 'utf8')))
  const row = {
    id: source.worldId,
    owner_uid: ownerUid,
    display_name: localizedWorldName(source, 'zh'),
    revision: 1,
    source_json: JSON.stringify(source),
  }
  return restoreSql([row], row.id, row.revision)
}

if (import.meta.main) {
  const [file, ownerUid] = process.argv.slice(2)
  if (!file || !ownerUid)
    throw new Error(
      'Usage: node scripts/import-world.ts <world.json> <your uid in Studio> > import.sql'
    )
  process.stdout.write(importWorldSql(file, ownerUid))
}
