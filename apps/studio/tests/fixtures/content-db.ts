/// <reference types="node" />
import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { onTestFinished, vi } from 'vitest'

type Value = string | number | null
type Statement = { run: () => Promise<unknown> }

/** The Studio database with all migrations and these users, and the part of D1 that the Worker calls. */
export function contentDb(...uids: string[]) {
  const db = new DatabaseSync(':memory:')
  onTestFinished(() => db.close())
  const migrations = new URL('../../migrations/', import.meta.url)
  for (const name of readdirSync(migrations).sort()) {
    db.exec(readFileSync(new URL(name, migrations), 'utf8'))
  }
  for (const uid of uids) {
    db.prepare('INSERT INTO users(uid,email) VALUES (?,?)').run(uid, `${uid}@test.invalid`)
  }
  const prepare = vi.fn((sql: string) => {
    const statement = db.prepare(sql.replace(/\?(\d+)/g, ':p$1'))
    let args: Record<string, Value> = {}
    const query = {
      bind: (...values: Value[]) => {
        args = Object.fromEntries(values.map((value, i) => [`p${i + 1}`, value]))
        return query
      },
      first: async () => statement.get(args) ?? null,
      all: async () => ({ results: statement.all(args) }),
      run: async () => ({ success: true, meta: statement.run(args) }),
    }
    return query
  })
  const batch = vi.fn(async (statements: Statement[]) => {
    db.exec('BEGIN')
    try {
      const results = []
      for (const statement of statements) results.push(await statement.run())
      db.exec('COMMIT')
      return results
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  })
  const addWorld = (id: string, source: unknown) => {
    db.prepare("INSERT INTO worlds(id,owner_uid,display_name,current_revision) VALUES (?,'owner',?,1)").run(id, id)
    db.prepare("INSERT INTO world_revisions(world_id,revision,source_json,created_by) VALUES (?,1,?,'owner')").run(id, JSON.stringify(source))
  }
  return { db, prepare, batch, addWorld }
}
