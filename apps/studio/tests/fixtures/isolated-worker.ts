import app from '../../worker/index.ts'
import { serveKeys } from './serve-keys.ts'

export { WorldPublisher } from '../../worker/index.ts'

// Runs the real API against the keys of the test, so isolated tests never contact Firebase.
export default {
  fetch(request, env, ctx) {
    serveKeys(env.TEST_KEYS)
    return app.fetch(request, env, ctx)
  },
} satisfies ExportedHandler<Env & { TEST_KEYS: unknown }>
