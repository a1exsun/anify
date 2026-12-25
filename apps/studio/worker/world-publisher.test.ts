import { completeReferenceFixture } from '../tests/fixtures/content.ts'
import { describe, expect, it, vi } from 'vitest'
import { createEmptyWorldSource } from './content-contract.ts'
import { WorldPublisher } from './world-publisher.ts'

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    constructor(
      protected ctx: unknown,
      protected env: unknown
    ) {}
  },
}))

function fixture(input = createEmptyWorldSource('anthromyth', 'Anthromyth')) {
  const records = new Map<string, unknown>()
  const publications = new Map<string, string>()
  const source = JSON.stringify(completeReferenceFixture(input))
  let current = 1
  let published = 0
  let deleted = false
  let kv: string | null = null
  let alarm: number | null = null
  const storage = {
    get: async (key: string) => structuredClone(records.get(key)),
    put: async (key: string, value: unknown) => {
      records.set(key, structuredClone(value))
    },
    delete: async (key: string) => records.delete(key),
    setAlarm: async (time: number) => {
      alarm = time
    },
    deleteAlarm: async () => {
      alarm = null
    },
    transaction: async (fn: (value: unknown) => Promise<unknown>) =>
      fn(storage),
  }
  const prepare = (sql: string) => ({
    bind: (...args: unknown[]) => ({
      first: async () => {
        if (sql.includes('SELECT current_revision'))
          return { current_revision: current }
        if (sql.includes('SELECT published_revision'))
          return { published_revision: published || null }
        if (sql.includes('SELECT source_json')) return { source_json: source }
        if (sql.includes('SELECT status')) {
          const status = publications.get(args[0] as string)
          return status ? { status } : null
        }
        throw new Error(`Unexpected query: ${sql}`)
      },
      run: async () => {
        if (sql.includes('INSERT INTO world_publications')) {
          if (!publications.has(args[0] as string))
            publications.set(args[0] as string, 'publishing')
        } else if (sql.includes('DELETE FROM worlds')) {
          deleted = true
        } else if (sql.includes('UPDATE worlds')) {
          published = args[1] as number
        } else if (sql.includes('UPDATE world_publications')) {
          publications.set(args[0] as string, 'published')
        } else throw new Error(`Unexpected mutation: ${sql}`)
      },
    }),
  })
  const batch = vi.fn(async (statements: { run: () => Promise<void> }[]) => {
    for (const statement of statements) await statement.run()
  })
  const put = vi.fn(async (_key: string, value: string) => {
    kv = value
  })
  const env = {
    CONTENT_DB: { prepare, batch },
    WORLD_DATA: { get: async () => kv, put },
  }
  const restart = () =>
    new WorldPublisher(
      { storage } as unknown as DurableObjectState,
      env as unknown as Env
    )
  return {
    restart,
    publisher: restart(),
    records,
    publications,
    batch,
    put,
    advance: () => {
      current++
    },
    wasDeleted: () => deleted,
    state: () => ({ published, kv: kv ? JSON.parse(kv) : null, alarm }),
  }
}

describe('world publication coordination', () => {
  it('rejects dangling references before creating publication work or writing KV', async () => {
    const source = createEmptyWorldSource('anthromyth', 'Test')
    for (const locale of ['zh', 'en'] as const) {
      source.locales[locale].metadata.outfits = [{ id: 'outfit', characterId: 'missing' }]
    }
    const f = fixture(source)
    const response = await f.publisher.publish('anthromyth', 'owner', 1)
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({
      error: 'World content validation failed',
      issues: expect.arrayContaining([expect.stringContaining('characterId')]),
    })
    expect(f.records.size).toBe(0)
    expect(f.publications.size).toBe(0)
    expect(f.put).not.toHaveBeenCalled()
    expect(f.state()).toEqual({ published: 0, kv: null, alarm: null })
  })

  it('serializes revisions even while the previous KV request is awaiting acknowledgement', async () => {
    const f = fixture()
    let release!: () => void
    let entered!: () => void
    const started = new Promise<void>((resolve) => {
      entered = resolve
    })
    const blocked = new Promise<void>((resolve) => {
      release = resolve
    })
    const write = f.put.getMockImplementation()!
    f.put.mockImplementationOnce(async (key, value) => {
      entered()
      await blocked
      await write(key, value)
    })
    const first = f.publisher.publish('anthromyth', 'owner', 1)
    await started
    f.advance()
    const second = f.publisher.publish('anthromyth', 'owner', 2)
    expect(f.put).toHaveBeenCalledTimes(1)
    release()
    expect((await first).status).toBe(200)
    expect((await second).status).toBe(200)
    expect(f.state()).toMatchObject({
      published: 2,
      kv: { revision: 2 },
      alarm: null,
    })
    expect(f.records.size).toBe(0)
  })

  it('makes a deletion wait for the running publication and then refuses it', async () => {
    const f = fixture()
    let release!: () => void
    const write = f.put.getMockImplementation()!
    const blocked = new Promise<void>((resolve) => {
      release = resolve
    })
    f.put.mockImplementationOnce(async (key, value) => {
      await blocked
      await write(key, value)
    })
    const publication = f.publisher.publish('anthromyth', 'owner', 1)
    const deletion = f.publisher.remove('anthromyth', 'owner')
    release()
    expect((await publication).status).toBe(200)
    expect((await deletion).status).toBe(409)
    expect(f.wasDeleted()).toBe(false)
  })

  it('refuses deletion while a failed publication awaits recovery', async () => {
    const f = fixture()
    f.put.mockRejectedValueOnce(new Error('KV unavailable'))
    await f.publisher.publish('anthromyth', 'owner', 1)
    expect((await f.restart().remove('anthromyth', 'owner')).status).toBe(409)
    expect(f.wasDeleted()).toBe(false)
  })

  it('recovers KV success/D1 failure after object recreation without rewriting KV', async () => {
    const f = fixture()
    f.batch.mockRejectedValueOnce(new Error('D1 unavailable'))
    expect((await f.publisher.publish('anthromyth', 'owner', 1)).status).toBe(
      503
    )
    expect(f.state()).toMatchObject({ published: 0, kv: { revision: 1 } })
    expect(f.state().alarm).not.toBeNull()
    expect([...f.publications.values()]).toEqual(['publishing'])
    await f.restart().alarm()
    expect(f.state()).toMatchObject({ published: 1, alarm: null })
    expect([...f.publications.values()]).toEqual(['published'])
    expect(f.put).toHaveBeenCalledTimes(1)
  })

  it('retries a KV failure before allowing the next revision to publish', async () => {
    const f = fixture()
    f.put.mockRejectedValueOnce(new Error('KV unavailable'))
    expect((await f.publisher.publish('anthromyth', 'owner', 1)).status).toBe(
      503
    )
    f.advance()
    expect((await f.restart().publish('anthromyth', 'owner', 2)).status).toBe(
      200
    )
    expect(
      f.put.mock.calls.map(([, value]) => JSON.parse(value).revision)
    ).toEqual([1, 1, 2])
    expect(f.state()).toMatchObject({ published: 2, kv: { revision: 2 } })
  })

  it('recognizes a D1 commit whose acknowledgement was lost', async () => {
    const f = fixture()
    const commit = f.batch.getMockImplementation()!
    f.batch.mockImplementationOnce(async (statements) => {
      await commit(statements)
      throw new Error('Acknowledgement lost')
    })
    expect((await f.publisher.publish('anthromyth', 'owner', 1)).status).toBe(
      503
    )
    await f.restart().alarm()
    expect(f.put).toHaveBeenCalledTimes(1)
    expect(f.batch).toHaveBeenCalledTimes(1)
    expect(f.records.size).toBe(0)
  })

  it('keeps retrying after prolonged outages and rejects obsolete requested revisions', async () => {
    const f = fixture()
    const write = f.put.getMockImplementation()!
    f.put.mockRejectedValue(new Error('KV unavailable'))
    await f.publisher.publish('anthromyth', 'owner', 1)
    await f.restart().alarm()
    expect(f.state().alarm).not.toBeNull()
    expect(f.records.size).toBe(1)
    expect((await f.restart().publish('anthromyth', 'owner', 1)).status).toBe(
      503
    )
    expect(f.publications.size).toBe(1)
    f.put.mockImplementation(write)
    await f.restart().alarm()
    f.advance()
    expect((await f.publisher.publish('anthromyth', 'owner', 1)).status).toBe(
      409
    )
  })
})
