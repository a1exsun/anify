import app from '../../worker/index.ts'

export { WorldPublisher } from '../../worker/index.ts'

// Runs the real API with synthetic identities, so isolated tests never contact Firebase.
export default {
  fetch(request, env, ctx) {
    const uid = request.headers.get('x-test-uid') ?? ''
    return app.fetch(request, { ...env, ANIFY_E2E_AUTH_UID: uid, ANIFY_E2E_AUTH_EMAIL: `${uid}@example.test` }, ctx)
  },
} satisfies ExportedHandler<Env>
