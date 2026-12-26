import { DurableObject } from 'cloudflare:workers'
import {
  ContentValidationError,
  buildPublishedBundle,
  publishedWorldKey,
  validatePublishedWorldSource,
  type WorldSourceSnapshot,
} from './content-contract.ts'

type PendingPublication = {
  id: string
  worldId: string
  revision: number
  requestedBy: string
  publishedAt: string
}

// One instance per world. The journal survives eviction; the queue also prevents
// alarm/RPC interleaving while external KV and D1 requests are awaiting results.
export class WorldPublisher extends DurableObject<Env> {
  private tail: Promise<unknown> = Promise.resolve()

  private serial<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.tail.then(operation)
    this.tail = result.catch(() => undefined)
    return result
  }

  async publish(
    worldId: string,
    uid: string,
    expectedRevision?: number
  ): Promise<Response> {
    return this.serial(async () => {
      try {
        await this.recover()
        const world = await this.env.CONTENT_DB.prepare(
          `SELECT current_revision FROM worlds w WHERE id = ?1
           AND (owner_uid = ?2 OR EXISTS (
             SELECT 1 FROM world_members WHERE world_id = w.id AND user_uid = ?2
           ))`
        )
          .bind(worldId, uid)
          .first<{ current_revision: number }>()
        if (!world)
          return Response.json({ error: 'World not found' }, { status: 404 })
        if (
          expectedRevision !== undefined &&
          expectedRevision !== world.current_revision
        ) {
          return Response.json(
            { error: 'The requested revision is no longer current' },
            { status: 409 }
          )
        }
        const pending: PendingPublication = {
          id: crypto.randomUUID(),
          worldId,
          revision: world.current_revision,
          requestedBy: uid,
          publishedAt: new Date().toISOString(),
        }
        // Validate before recording a job that would otherwise retry forever.
        validatePublishedWorldSource(await this.sourceOf(pending), worldId)
        await this.ctx.storage.transaction(async (storage) => {
          await storage.put('pending', pending)
          await storage.setAlarm(Date.now() + 60_000)
        })
        return Response.json(await this.recover())
      } catch (error) {
        if (error instanceof ContentValidationError) {
          return Response.json(
            { error: 'World content validation failed', issues: error.issues },
            { status: 400 }
          )
        }
        console.error('World publication pending recovery', error)
        const pending = await this.ctx.storage.get('pending')
        return Response.json(
          {
            error: pending
              ? 'Publication could not be completed; recovery will retry automatically'
              : 'Publication could not be started; please retry',
          },
          { status: 503 }
        )
      }
    })
  }

  // Deletion shares the publication queue and journal, so it can never leave a
  // published KV bundle without its D1 source.
  async remove(worldId: string, ownerUid: string): Promise<Response> {
    return this.serial(async () => {
      if (await this.ctx.storage.get('pending')) {
        return Response.json(
          { error: 'This world is being published and cannot be deleted' },
          { status: 409 }
        )
      }
      const world = await this.env.CONTENT_DB.prepare(
        'SELECT published_revision FROM worlds WHERE id = ?1 AND owner_uid = ?2'
      )
        .bind(worldId, ownerUid)
        .first<{ published_revision: number | null }>()
      if (!world)
        return Response.json({ error: 'World not found' }, { status: 404 })
      if (world.published_revision !== null) {
        return Response.json(
          { error: 'A published world cannot be deleted' },
          { status: 409 }
        )
      }
      await this.env.CONTENT_DB.prepare('DELETE FROM worlds WHERE id = ?1')
        .bind(worldId)
        .run()
      return new Response(null, { status: 204 })
    })
  }

  async alarm(): Promise<void> {
    await this.serial(async () => {
      try {
        await this.recover()
      } catch (error) {
        console.error('World publication recovery failed', error)
        await this.ctx.storage.setAlarm(Date.now() + 60_000)
      }
    })
  }

  private async sourceOf(pending: PendingPublication) {
    const row = await this.env.CONTENT_DB.prepare(
      'SELECT source_json FROM world_revisions WHERE world_id = ?1 AND revision = ?2'
    )
      .bind(pending.worldId, pending.revision)
      .first<{ source_json: string }>()
    if (!row) throw new Error('Publication revision not found')
    return JSON.parse(row.source_json) as WorldSourceSnapshot
  }

  private async recover() {
    const pending = await this.ctx.storage.get<PendingPublication>('pending')
    if (!pending) return null
    // It was valid when it was recorded. Checking it again would block the world for good if a rule was added since.
    const { bundle, serialized } = await buildPublishedBundle(
      await this.sourceOf(pending),
      pending.revision,
      pending.publishedAt
    )
    const key = publishedWorldKey(pending.worldId)
    const bundleBytes = new TextEncoder().encode(serialized).byteLength
    const result = {
      key,
      bundleBytes,
      revision: bundle.revision,
      sourceHash: bundle.sourceHash,
      publishedAt: pending.publishedAt,
    }
    const publication = await this.env.CONTENT_DB.prepare(
      'SELECT status FROM world_publications WHERE id = ?1'
    )
      .bind(pending.id)
      .first<{ status: string }>()
    // A lost D1 acknowledgement must not trigger another KV write after commit.
    if (publication?.status !== 'published') {
      await this.env.CONTENT_DB.prepare(
        `INSERT INTO world_publications
         (id, world_id, revision, status, source_hash, bundle_bytes, requested_by, created_at)
         VALUES (?1, ?2, ?3, 'publishing', ?4, ?5, ?6, CURRENT_TIMESTAMP)
         ON CONFLICT(id) DO NOTHING`
      )
        .bind(
          pending.id,
          pending.worldId,
          pending.revision,
          bundle.sourceHash,
          bundleBytes,
          pending.requestedBy
        )
        .run()

      // KV reads can be stale. Until D1 commits, replay only this immutable
      // journal entry, never choose a revision from a potentially cached read.
      if ((await this.env.WORLD_DATA.get(key)) !== serialized) {
        await this.env.WORLD_DATA.put(key, serialized, {
          metadata: {
            revision: bundle.revision,
            sourceHash: bundle.sourceHash,
          },
        })
      }
      await this.env.CONTENT_DB.batch([
        this.env.CONTENT_DB.prepare(
          `UPDATE worlds SET published_revision = ?2, published_at = ?3,
           updated_at = CURRENT_TIMESTAMP WHERE id = ?1`
        ).bind(pending.worldId, pending.revision, pending.publishedAt),
        this.env.CONTENT_DB.prepare(
          `UPDATE world_publications SET status = 'published', error_message = NULL,
           completed_at = CURRENT_TIMESTAMP WHERE id = ?1`
        ).bind(pending.id),
      ])
    }
    await this.ctx.storage.transaction(async (storage) => {
      await storage.delete('pending')
      await storage.deleteAlarm()
    })
    return result
  }
}
