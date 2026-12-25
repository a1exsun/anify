// One folder above the code: `node --run test` looks for tests right below src only.
import assert from 'node:assert/strict'
import test from 'node:test'
import { ApiRequestError, describeApiError, parseApiErrorPayload } from './adventure-entry/api-error.ts'
import { AdventureEntryError, createMutationGate, type MutationStatus } from './adventure-entry/mutation-gate.ts'
import { errorCode } from './adventure-entry/refusals.ts'

const done = () => {}
const lost = new TypeError('Failed to fetch')

/** `Promise.withResolvers`, which the TypeScript target does not know yet. */
function pending() {
  let resolve!: () => void, reject!: (error: unknown) => void
  const promise = new Promise<void>((...ends) => { [resolve, reject] = ends })
  return { promise, resolve, reject }
}

/** A gate with numbered keys. `keys` lists what was really sent, in order. */
function open() {
  const keys: string[] = [], statuses: MutationStatus[] = []
  let made = 0
  const run = createMutationGate(() => `key-${++made}`, (status) => statuses.push(status))
  const attempt = (signature: string, failure?: unknown, settle: () => void | Promise<void> = done) => run(signature, async (key) => {
    keys.push(key)
    if (failure) throw failure
  }, settle)
  const fail = (signature: string, failure: unknown = lost) => assert.rejects(attempt(signature, failure), (error) => error === failure)
  /** Stays under way until it is ended. */
  const hold = (signature: string) => {
    const { promise, resolve, reject } = pending()
    return { promise: run(signature, (key) => { keys.push(key); return promise }, done), resolve, reject }
  }
  return { run, keys, statuses, attempt, fail, hold }
}
const isBusy = (error: unknown) => error instanceof AdventureEntryError && error.code === 'busy'

test('a repeated click joins the running mutation, and a different one is refused without being sent', async () => {
  const { keys, statuses, attempt, hold } = open()
  const first = hold('a:enter'), second = attempt('a:enter')
  assert.equal(second, first.promise)
  await assert.rejects(attempt('a:leave'), isBusy)
  first.resolve()
  await second
  assert.deepEqual(keys, ['key-1'])
  assert.deepEqual(statuses, [{ signature: 'a:enter', busy: true, error: null }, { signature: 'a:enter', busy: false, error: null }])
  await attempt('a:leave')
  assert.deepEqual(keys, ['key-1', 'key-2'])
})

test('a click while the answer is still being settled joins too', async () => {
  const { keys, attempt } = open()
  const { promise, resolve } = pending()
  const first = attempt('a:enter', undefined, () => promise)
  await new Promise(setImmediate)
  const second = attempt('a:enter')
  resolve()
  await Promise.all([first, second])
  assert.deepEqual(keys, ['key-1'])
})

test('every click learns of the failure, and the gate opens again', async () => {
  const { keys, statuses, attempt, hold } = open()
  const first = hold('a:enter'), second = attempt('a:enter')
  first.reject(lost)
  for (const promise of [first.promise, second]) await assert.rejects(promise, (error) => error === lost)
  assert.deepEqual(statuses.at(-1), { signature: 'a:enter', busy: false, error: lost })
  await attempt('a:leave')
  assert.deepEqual(keys, ['key-1', 'key-2'])
})

test('a retry keeps its key while the outcome is unknown and gets a new one after a success', async () => {
  const { keys, attempt, fail } = open()
  await fail('a:enter')
  await fail('a:enter', new ApiRequestError('unavailable', 503, null))
  await fail('a:enter', new ApiRequestError('timeout', 408, null))
  // It was carried out, but the save could not be read back.
  await assert.rejects(attempt('a:enter', undefined, () => { throw new ApiRequestError('expired', 401, null) }))
  await attempt('a:enter')
  await attempt('a:enter')
  assert.deepEqual(keys, ['key-1', 'key-1', 'key-1', 'key-1', 'key-1', 'key-2'])
})

test('a refused mutation, or an answer that no longer fits the save, gets a new key', async () => {
  const { keys, attempt, fail } = open()
  await fail('a:enter', new ApiRequestError('conflict', 409, null))
  await assert.rejects(attempt('a:enter', undefined, () => { throw new AdventureEntryError('outOfSync') }))
  await attempt('a:enter')
  assert.deepEqual(keys, ['key-1', 'key-2', 'key-3'])
})

test('another account has its own keys, waits for the running mutation and leaves a lost one of the first account alone', async () => {
  const { run, keys, attempt, fail, hold } = open()
  const first = hold('a:enter')
  await assert.rejects(attempt('b:enter'), isBusy)
  first.reject(lost)
  await assert.rejects(first.promise)
  await attempt('b:enter', undefined, () => run.beginRead('b:')())
  await fail('a:enter')
  assert.deepEqual(keys, ['key-1', 'key-2', 'key-1'])
  // Only a read of the first account's own state makes its next try a new decision.
  run.beginRead('a:')()
  await attempt('a:enter')
  assert.deepEqual(keys, ['key-1', 'key-2', 'key-1', 'key-3'])
})

test('a read settles only what had failed before it began', async () => {
  const { run, keys, attempt, fail, hold } = open()
  const early = run.beginRead('a:')
  await fail('a:enter')
  early()
  const beforeRetry = run.beginRead('a:')
  await fail('a:enter')
  beforeRetry()
  const again = hold('a:enter'), during = run.beginRead('a:')
  during()
  again.reject(lost)
  await assert.rejects(again.promise)
  during()
  await attempt('a:enter')
  assert.deepEqual(keys, ['key-1', 'key-1', 'key-1', 'key-1'])
})

test('refusals of the server name a reason the player can act on, and other failures name none', () => {
  const refusal = (status: number, error: string) => errorCode(new ApiRequestError(error, status, { error }))
  assert.equal(refusal(404, 'companion_not_found'), 'unavailable')
  assert.equal(refusal(409, 'world_revision_conflict'), 'worldChanged')
  assert.equal(refusal(409, 'adventure_active'), 'leaveFirst')
  assert.equal(refusal(409, 'pending_turn'), 'turnRunning')
  assert.equal(refusal(409, 'active_slot_mismatch'), 'outOfSync')
  assert.equal(errorCode(new AdventureEntryError('busy')), 'busy')
  assert.equal(refusal(503, 'save_read_failed'), undefined)
  for (const payload of [null, 'text', { error: 1 }]) assert.equal(errorCode(new ApiRequestError('failed', 500, payload)), undefined)
  assert.equal(errorCode(lost), undefined)
})

test('an error answer is read as JSON or text and described within 240 characters', () => {
  assert.equal(parseApiErrorPayload(' \n'), null)
  assert.deepEqual(parseApiErrorPayload('{"error":"pending_turn"}'), { error: 'pending_turn' })
  assert.equal(parseApiErrorPayload(' Bad gateway '), 'Bad gateway')
  assert.equal(describeApiError({ message: ' ', error: ' pending_turn ' }, 409), 'pending_turn')
  assert.equal(describeApiError('Bad gateway', 502), 'Bad gateway')
  for (const payload of [null, [], {}]) assert.equal(describeApiError(payload, 500), 'Request failed with HTTP 500.')
  assert.equal(describeApiError('x'.repeat(240), 500), 'x'.repeat(240))
  assert.equal(describeApiError('x'.repeat(241), 500), `${'x'.repeat(239)}…`)
})
