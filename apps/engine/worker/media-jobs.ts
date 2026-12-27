import {
  mediaEndpoint,
  mediaWorkflow,
  outputFile,
  type MediaEnvironment,
  type MediaInput,
  type MediaJob,
  type MediaKind,
} from './media-model.ts';

type Storage = Pick<DurableObjectStorage, 'sql' | 'setAlarm' | 'deleteAlarm'>;
const MAX_MEDIA_BYTES = 32 * 1024 * 1024;
const DEADLINE_MS = 30 * 60 * 1000;
const MONTHLY_LIMIT = 1000;
const MEDIA_CANCELLED_MESSAGE = 'Generation cancelled.';
// Fixed memories mimic a short render; fixed illustrations appear at once.
const FIXED_RENDER_MS = 3000;

// One task per checked turn's illustration, otherwise one per memory content.
async function requestKey(identity: string[]): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(identity)));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export class MediaJobs {
  private storage: Storage;
  private lastWakeAt = 0;
  private env: MediaEnvironment;
  private fetchImpl: typeof fetch;
  constructor(
    storage: Storage,
    env: MediaEnvironment,
    fetchImpl: typeof fetch = fetch,
  ) {
    this.storage = storage;
    this.env = env;
    this.fetchImpl = fetchImpl.bind(globalThis);
    storage.sql.exec(`CREATE TABLE IF NOT EXISTS adventure_media_jobs (
      id TEXT PRIMARY KEY, request_key TEXT UNIQUE NOT NULL, data TEXT NOT NULL
    )`);
  }

  private pending(): MediaJob[] {
    return this.storage.sql
      .exec<{ data: string }>("SELECT data FROM adventure_media_jobs WHERE json_extract(data, '$.status') IN ('queued', 'running')")
      .toArray()
      .map((row) => JSON.parse(row.data));
  }
  private generatedInMonthOf(now: number): number {
    const date = new Date(now);
    return this.storage.sql.exec<{ count: number }>(
      "SELECT count(*) AS count FROM adventure_media_jobs WHERE json_extract(data, '$.created_at') >= ? AND json_extract(data, '$.fixed_asset') IS NULL",
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1),
    ).toArray()[0]!.count;
  }
  get(id: string): MediaJob | null {
    const row = this.storage.sql
      .exec<{ data: string }>(
        'SELECT data FROM adventure_media_jobs WHERE id=?',
        id,
      )
      .toArray()[0];
    return row ? JSON.parse(row.data) : null;
  }
  getMany(ids: string[]): MediaJob[] {
    return this.storage.sql.exec<{ data: string }>(
      'SELECT data FROM adventure_media_jobs WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(ids),
    ).toArray().map((row) => JSON.parse(row.data));
  }
  recent(sessionId: string, limit: number): MediaJob[] {
    if (!sessionId || sessionId.length > 200 || !Number.isInteger(limit) || limit < 1 || limit > 100)
      throw new Error('Invalid media history query.');
    return this.storage.sql.exec<{ data: string }>(
      "SELECT data FROM adventure_media_jobs WHERE json_extract(data, '$.adventure_session_id')=? ORDER BY json_extract(data, '$.created_at') DESC, id DESC LIMIT ?",
      sessionId, limit,
    ).toArray().map((row) => JSON.parse(row.data));
  }
  /** Stop a queued or running task at the player's request. */
  async cancel(id: string): Promise<MediaJob | null> {
    const job = this.get(id);
    if (!job || !['queued', 'running'].includes(job.status)) return job;
    if (!job.fixed_asset) {
      // Best effort: the runtime may already be gone, and the task still ends.
      try {
        await this.request(job, 'interrupt', { prompt_id: job.task_id });
        await this.request(job, 'queue', { delete: [job.task_id] });
      } catch {
        // Nothing to interrupt; the job is failed below either way.
      }
    }
    this.fail(job, MEDIA_CANCELLED_MESSAGE);
    return job;
  }
  /**
   * Start the runtime wake as soon as a task exists. The first request to a
   * sleeping container is what boots it, and that boot takes minutes, so it
   * must not wait for the first alarm tick.
   */
  async wakeNow(kinds: MediaKind[]): Promise<void> {
    await Promise.all([...new Set(kinds)].map(async (kind) => {
      try {
        const url = new URL('anify/runtime', mediaEndpoint(this.env, kind));
        await this.fetchImpl(url, {
          headers: { Authorization: `Bearer ${this.env.OIY_API_KEY}` },
          signal: AbortSignal.timeout(20_000),
        });
      } catch {
        // Best effort; the alarm keeps retrying and re-issues the wake.
      }
    }));
  }
  /**
   * Keep pending work moving while somebody is watching it. A stalled alarm is
   * invisible to the player (the card just sits at queued), so a read from the
   * UI repairs the schedule and re-issues the wake, throttled on this instance.
   */
  async kick(): Promise<void> {
    const pending = this.pending().filter((job) => !job.fixed_asset);
    if (!pending.length) return;
    if (Date.now() - this.lastWakeAt < 8_000) return;
    this.lastWakeAt = Date.now();
    await this.storage.setAlarm(Date.now() + 1);
    await this.wakeNow(pending.map((job) => job.kind));
  }
  /** The illustration bound to one checked turn, if the GM submitted it. */
  async illustration(sessionId: string, operationId: string): Promise<MediaJob | null> {
    const key = await requestKey(['illustration', 'image', sessionId, operationId]);
    const row = this.storage.sql
      .exec<{ data: string }>('SELECT data FROM adventure_media_jobs WHERE request_key=?', key)
      .toArray()[0];
    return row ? JSON.parse(row.data) : null;
  }
  private save(job: MediaJob): void {
    job.updated_at = Date.now();
    this.storage.sql.exec(
      'UPDATE adventure_media_jobs SET data=? WHERE id=?',
      JSON.stringify(job),
      job.task_id,
    );
  }
  async enqueue(kind: MediaKind, input: MediaInput): Promise<MediaJob> {
    if (!input.fixed_asset) mediaEndpoint(this.env, kind);
    const key = await requestKey(input.illustration
      ? ['illustration', kind, input.adventure_session_id, input.illustration.operation_id]
      : [kind, input.adventure_session_id, input.summary, input.prompt]);
    const existing = this.storage.sql
      .exec<{ data: string }>(
        'SELECT data FROM adventure_media_jobs WHERE request_key=?',
        key,
      )
      .toArray()[0];
    if (existing) {
      const job: MediaJob = JSON.parse(existing.data);
      if (['queued', 'running'].includes(job.status))
        await this.storage.setAlarm(Date.now() + 1);
      return job;
    }
    if (this.pending().length >= 4)
      throw new Error('Wait for an existing media task to finish.');
    const now = Date.now();
    if (!input.fixed_asset && this.generatedInMonthOf(now) >= MONTHLY_LIMIT)
      throw new Error(`This player has used all ${MONTHLY_LIMIT} pictures and videos of this calendar month. Generation works again on the first day of next month (UTC).`);
    const job: MediaJob = {
      ...input,
      task_id: crypto.randomUUID(),
      kind,
      status: !input.fixed_asset ? 'queued' : input.illustration ? 'completed' : 'running',
      created_at: now,
      updated_at: now,
      error: null,
      asset_key: null,
    };
    this.storage.sql.exec(
      'INSERT INTO adventure_media_jobs(id,request_key,data) VALUES(?,?,?)',
      job.task_id,
      key,
      JSON.stringify(job),
    );
    if (job.status !== 'completed') await this.storage.setAlarm(now + 1);
    return job;
  }
  private async request(
    job: MediaJob,
    path: string,
    body?: object,
  ): Promise<Response> {
    const url = new URL(path, mediaEndpoint(this.env, job.kind));
    const response = await this.fetchImpl(url, {
      method: body ? 'POST' : 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(75_000),
      headers: {
        Authorization: `Bearer ${this.env.OIY_API_KEY}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      throw new Error('Media endpoint redirected a credentialed request.');
    }
    return response;
  }
  private fail(job: MediaJob, message: string): void {
    job.status = 'failed';
    job.error = message;
    this.save(job);
  }
  async alarm(): Promise<void> {
    const pending = this.pending();
    if (!pending.length) {
      await this.storage.deleteAlarm();
      return;
    }
    // Persist the next wake before network I/O. A restart must not strand queued work.
    const instant = pending.some((job) => job.illustration || job.fixed_asset);
    const queued = pending.some((job) => job.status === 'queued' && !job.fixed_asset);
    await this.storage.setAlarm(Date.now() + (instant ? 1000 : queued ? 5_000 : 15_000));
    for (const job of pending) {
      try {
        await this.advance(job);
      } catch (error) {
        console.warn(JSON.stringify({ type: 'media_retry', taskId: job.task_id, kind: job.kind,
          error: error instanceof Error ? error.name : 'UnknownError',
          illegalInvocation: error instanceof Error && /illegal invocation/i.test(error.message) }));
        // Network timeouts may have accepted a prompt. The stable ID is retried
        // only against the runtime's durable-receipt protocol, never bare ComfyUI.
      }
    }
  }
  private async advance(job: MediaJob): Promise<void> {
    if (job.fixed_asset) {
      if (Date.now() - job.created_at >= FIXED_RENDER_MS) {
        job.status = 'completed';
        this.save(job);
      }
      return;
    }
    if (Date.now() - job.created_at >= DEADLINE_MS + 5 * 60 * 1000) {
      this.fail(job, 'Generation timed out; cancellation could not be confirmed. Check the media service.');
      return;
    }
    if (Date.now() - job.created_at >= DEADLINE_MS) {
      const interrupted = await this.request(job, 'interrupt', {
        prompt_id: job.task_id,
      });
      const dequeued = await this.request(job, 'queue', {
        delete: [job.task_id],
      });
      if (interrupted.ok && dequeued.ok)
        this.fail(
          job,
          'Generation exceeded its time limit and cancellation was requested.',
        );
      return;
    }
    const history = await this.request(job, `history/${job.task_id}`);
    if (!history.ok) {
      if ([401, 403, 404, 409, 410].includes(history.status)) {
        this.fail(job, 'Media service cannot be accessed. Check its configuration.');
      }
      return;
    }
    const entry = (
      (await history.json()) as Record<string, Record<string, unknown>>
    )[job.task_id];
    if (entry) {
      const status = (entry.status as { status_str?: string } | undefined)
        ?.status_str;
      if (status === 'error') {
        this.fail(job, 'Generation failed or was interrupted.');
        return;
      }
      if (status === 'success') {
        await this.storeOutput(job, entry);
        return;
      }
    }
    if (job.status === 'running') return;
    const capabilities = await this.request(job, 'anify/runtime');
    if (capabilities.status === 404) {
      this.fail(job, 'Media runtime is missing the required task protocol.');
      return;
    }
    if (!capabilities.ok) return;
    const runtime = (await capabilities.json()) as {
      protocol?: number;
      durablePrompts?: boolean;
      queueProtection?: boolean;
    };
    if (
      runtime.protocol !== 1 ||
      !runtime.durablePrompts ||
      !runtime.queueProtection
    ) {
      this.fail(job, 'Media runtime does not support reliable task execution.');
      return;
    }
    const submitted = await this.request(job, 'prompt', {
      prompt_id: job.task_id,
      prompt: mediaWorkflow(job, this.env.OIY_IMAGE_MODEL),
    });
    if (submitted.ok) {
      const response = (await submitted.json()) as { prompt_id?: string };
      if (response.prompt_id !== job.task_id) {
        this.fail(job, 'Media task identity mismatch.');
        return;
      }
      job.status = 'running';
      this.save(job);
    } else if (
      submitted.status >= 400 &&
      submitted.status < 500 &&
      submitted.status !== 429
    ) {
      this.fail(job, 'Media runtime rejected this generation request.');
    }
  }
  private async storeOutput(
    job: MediaJob,
    entry: Record<string, unknown>,
  ): Promise<void> {
    const file = outputFile(entry, job.kind);
    if (!file) {
      this.fail(job, 'Generation completed without the expected media file.');
      return;
    }
    const response = await this.request(
      job,
      `view?${new URLSearchParams(file)}`,
    );
    if (!response.ok || !response.body) return;
    if (Number(response.headers.get('Content-Length')) > MAX_MEDIA_BYTES) {
      await response.body.cancel();
      this.fail(job, 'Generated media exceeds the size limit.');
      return;
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_MEDIA_BYTES) {
        await reader.cancel();
        this.fail(job, 'Generated media exceeds the size limit.');
        return;
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const signature =
      job.kind === 'image'
        ? size >= 8 &&
          bytes
            .slice(0, 8)
            .every(
              (byte, index) =>
                byte === [137, 80, 78, 71, 13, 10, 26, 10][index],
            )
        : size >= 12 && new TextDecoder().decode(bytes.slice(4, 8)) === 'ftyp';
    if (!signature) {
      this.fail(job, 'Generated file is not a valid media container.');
      return;
    }
    const extension = job.kind === 'image' ? 'png' : 'mp4';
    const key = `private-adventure-media/${job.task_id}.${extension}`;
    await this.env.ANIFY_MEDIA_ASSETS!.put(key, bytes, {
      httpMetadata: {
        contentType: job.kind === 'image' ? 'image/png' : 'video/mp4',
      },
    });
    job.asset_key = key;
    job.status = 'completed';
    job.error = null;
    this.save(job);
  }
}
