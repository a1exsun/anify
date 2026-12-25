import { DurableObject } from 'cloudflare:workers';
import { MediaJobs } from './media-jobs.ts';
import type { MediaInput, MediaKind } from './media-model.ts';

export class AdventureMedia extends DurableObject<Env> {
  private jobs: MediaJobs;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.jobs = new MediaJobs(ctx.storage, env);
  }
  async enqueue(kind: MediaKind, input: MediaInput) {
    const job = await this.jobs.enqueue(kind, input);
    // The first request to a sleeping container boots it, and that boot takes
    // minutes, so start the wake with the submission instead of the first poll.
    if (job.status === 'queued') this.ctx.waitUntil(this.jobs.wakeNow([kind]).catch(() => undefined));
    return job;
  }
  async get(id: string) {
    return this.jobs.get(id);
  }
  async getMany(ids: string[]) {
    return this.jobs.getMany(ids);
  }
  async recent(sessionId: string, limit: number) {
    const jobs = this.jobs.recent(sessionId, limit);
    // The client polls this while it waits, so a stalled alarm is repaired here
    // instead of leaving the card at queued with nothing driving it.
    this.ctx.waitUntil(this.jobs.kick().catch(() => undefined));
    return jobs;
  }
  async illustration(sessionId: string, operationId: string) {
    return this.jobs.illustration(sessionId, operationId);
  }
  async cancel(id: string) {
    return this.jobs.cancel(id);
  }
  async kick() {
    return this.jobs.kick();
  }
  async alarm() {
    await this.jobs.alarm();
  }
}
