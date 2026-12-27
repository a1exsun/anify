import app, { ModuleDraft } from '../../worker/index.ts'
import { serveKeys } from './serve-keys.ts'

export { ModuleDraft, ModulePublisher, WorldPublisher } from '../../worker/index.ts'

/** Gives a page two seconds instead of 40, and lets a test end the 30 days of a draft. */
export class ImpatientModuleDraft extends ModuleDraft {
  protected patience = 2_000
  expire() {
    return this.alarm()
  }
}

// Runs the real API against the keys of the test, so isolated tests never contact Firebase.
export default {
  fetch(request, env, ctx) {
    serveKeys(env.TEST_KEYS, env.GITHUB_API)
    // A test that cannot know its address in advance leaves the variable out.
    return app.fetch(request, { ...env, STUDIO_ORIGIN: env.STUDIO_ORIGIN ?? new URL(request.url).origin }, ctx)
  },
} satisfies ExportedHandler<Env & { TEST_KEYS: unknown }>
