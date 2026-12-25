// Stands in for `cloudflare:workers`, which only exists inside the Workers runtime.
export class DurableObject {
  constructor(protected ctx: unknown, protected env: unknown) {}
}
export class WorkerEntrypoint {
  constructor(protected ctx: unknown, protected env: unknown) {}
}
