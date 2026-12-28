import app, { ModuleDraft, ModulePublisher } from '../../worker/index.ts'
import { serveKeys } from './serve-keys.ts'

export { DraftEntrypoint, ModuleDraft, ModulePublisher } from '../../worker/index.ts'

/** Lets a test see when the publisher looks again, and not wait for it. */
export class ObservedModulePublisher extends ModulePublisher {
  next() {
    return this.ctx.storage.getAlarm()
  }
}

/** Gives a page two seconds instead of 40 to answer and one instead of 15 to appear, a waiting run three instead of 50, and lets a test end the 30 days of a draft. */
export class ImpatientModuleDraft extends ModuleDraft {
  /** As a draft kept its trial before the answer named the version. */
  async forgetVersionOfTrial(): Promise<void> {
    const { version, trial } = (await this.ctx.storage.get<{ version: number; trial: object }>('trial'))!
    await this.ctx.storage.put('trial', { version, trial: { ...trial, version: undefined } })
  }

  protected patience = 2_000
  protected queueing = 3_000
  protected arrival = 1_000
  expire() {
    return this.alarm()
  }
}

// Runs the real API against the keys of the test, so isolated tests never contact Firebase.
export default {
  fetch(request, env, ctx) {
    serveKeys(env.TEST_KEYS, env.GITHUB_API)
    return app.fetch(request, env, ctx)
  },
} satisfies ExportedHandler<Env & { TEST_KEYS: unknown }>
