import { expect, it, vi } from 'vitest'
import { TIDE_HARBOR, playableWorldSource } from '../tests/fixtures/playable-worlds.ts'
import { contentDb } from '../tests/fixtures/content-db.ts'
import { WorldPublisher } from './world-publisher.ts'

vi.mock('cloudflare:workers', () => import('../tests/fixtures/cloudflare-workers.ts'))

/** One world on the real tables. `restart` is what an eviction leaves: the stored journal and nothing else. */
function fixture() {
  const { db, prepare, batch, addWorld } = contentDb('owner')
  const source = playableWorldSource('world', TIDE_HARBOR)
  addWorld('world', source)
  const records = new Map<string, unknown>()
  let alarm: number | null = null
  const storage = {
    get: async (key: string) => structuredClone(records.get(key)),
    put: async (key: string, value: unknown) => { records.set(key, structuredClone(value)) },
    delete: async (key: string) => records.delete(key),
    setAlarm: async (time: number) => { alarm = time },
    deleteAlarm: async () => { alarm = null },
    transaction: async (run: (value: unknown) => Promise<unknown>) => run(storage),
  }
  let kv: string | null = null
  const put = vi.fn(async (_key: string, value: string) => { kv = value })
  const env = { CONTENT_DB: { prepare, batch }, WORLD_DATA: { get: async () => kv, put } }
  const restart = () => new WorldPublisher({ storage } as unknown as DurableObjectState, env as unknown as Env)
  return {
    restart,
    /** Time passes: the platform clears the alarm and then calls the object. */
    ring: () => { alarm = null; return restart().alarm() },
    publisher: restart(),
    batch,
    prepare,
    put,
    advance: () => {
      db.prepare("INSERT INTO world_revisions(world_id,revision,source_json,created_by) VALUES ('world',2,?,'owner')").run(JSON.stringify(source))
      db.exec("UPDATE worlds SET current_revision=2 WHERE id='world'")
    },
    /** Leaves a revision with content that the rules of today refuse. */
    outdate: (revision: number) => db.prepare("UPDATE world_revisions SET source_json=json_set(source_json,'$.locales.zh.metadata.areas',json('[]')) WHERE revision=?").run(revision),
    state: () => ({
      published: db.prepare("SELECT published_revision FROM worlds WHERE id='world'").get()!.published_revision,
      jobs: db.prepare('SELECT status FROM world_publications ORDER BY revision').all().map(({ status }) => status),
      kv: kv && JSON.parse(kv).revision,
      pending: records.size > 0 === (alarm !== null) ? alarm !== null : 'journal without alarm, or alarm without journal',
    }),
  }
}

it('serializes revisions even while the previous KV request is awaiting acknowledgement', async () => {
  const f = fixture()
  let release!: () => void
  const blocked = new Promise<void>((resolve) => { release = resolve })
  const write = f.put.getMockImplementation()!
  f.put.mockImplementationOnce(async (key, value) => {
    await blocked
    await write(key, value)
  })
  const first = f.publisher.publish('world', 'owner', 1)
  await vi.waitFor(() => expect(f.put).toHaveBeenCalled())
  f.advance()
  const second = f.publisher.publish('world', 'owner', 2)
  expect(f.put).toHaveBeenCalledTimes(1)
  release()
  expect((await first).status).toBe(200)
  expect((await second).status).toBe(200)
  expect(f.state()).toEqual({ published: 2, jobs: ['published', 'published'], kv: 2, pending: false })
})

it.each([
  ['a failed commit', false],
  ['a commit whose acknowledgement was lost', true],
])('recovers from %s after a restart without writing KV again', async (_, committed) => {
  const f = fixture()
  const commit = f.batch.getMockImplementation()!
  f.batch.mockImplementationOnce(async (statements) => {
    if (committed) await commit(statements)
    throw new Error('D1 unavailable')
  })
  expect((await f.publisher.publish('world', 'owner', 1)).status).toBe(503)
  expect(f.state()).toEqual({
    published: committed ? 1 : null, jobs: [committed ? 'published' : 'publishing'], kv: 1, pending: true,
  })
  await f.ring()
  expect(f.state()).toEqual({ published: 1, jobs: ['published'], kv: 1, pending: false })
  expect(f.put).toHaveBeenCalledTimes(1)
  expect(f.batch).toHaveBeenCalledTimes(committed ? 1 : 2)
})

it('retries a KV failure before allowing the next revision to publish', async () => {
  const f = fixture()
  f.put.mockRejectedValueOnce(new Error('KV unavailable'))
  expect((await f.publisher.publish('world', 'owner', 1)).status).toBe(503)
  f.advance()
  expect((await f.restart().publish('world', 'owner', 2)).status).toBe(200)
  expect(f.put.mock.calls.map(([, value]) => JSON.parse(value).revision)).toEqual([1, 1, 2])
  expect(f.state()).toEqual({ published: 2, jobs: ['published', 'published'], kv: 2, pending: false })
})

it('finishes a recorded publication even when a newer rule refuses its content', async () => {
  const f = fixture()
  f.put.mockRejectedValueOnce(new Error('KV unavailable'))
  expect((await f.publisher.publish('world', 'owner', 1)).status).toBe(503)
  f.advance()
  f.outdate(1)
  expect((await f.restart().publish('world', 'owner', 2)).status).toBe(200)
  expect(f.state()).toEqual({ published: 2, jobs: ['published', 'published'], kv: 2, pending: false })
  f.outdate(2)
  expect((await f.publisher.publish('world', 'owner', 2)).status).toBe(400)
})

it('goes on with the next request after a deletion that failed in the database', async () => {
  const f = fixture()
  f.prepare.mockImplementationOnce(() => { throw new Error('D1 unavailable') })
  await expect(f.publisher.remove('world', 'owner')).rejects.toThrow('D1 unavailable')
  expect((await f.publisher.publish('world', 'owner', 1)).status).toBe(200)
  expect((await f.publisher.remove('world', 'owner')).status).toBe(409)
})

it('keeps retrying after prolonged outages and rejects obsolete requested revisions', async () => {
  const f = fixture()
  const write = f.put.getMockImplementation()!
  f.put.mockRejectedValue(new Error('KV unavailable'))
  await f.publisher.publish('world', 'owner', 1)
  await f.ring()
  expect((await f.restart().publish('world', 'owner', 1)).status).toBe(503)
  expect(f.state()).toEqual({ published: null, jobs: ['publishing'], kv: null, pending: true })
  f.put.mockImplementation(write)
  await f.ring()
  expect(f.state().published).toBe(1)
  f.advance()
  expect((await f.publisher.publish('world', 'owner', 1)).status).toBe(409)
})
