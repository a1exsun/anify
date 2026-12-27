import { expect, it, vi } from 'vitest'
import { contentDb } from '../tests/fixtures/content-db.ts'
import { firebaseToken, keySet, PROJECT } from '../tests/fixtures/firebase.ts'
import { serveKeys } from '../tests/fixtures/serve-keys.ts'
import app from './index.ts'

vi.mock('cloudflare:workers', () => import('../tests/fixtures/cloudflare-workers.ts'))
// Only the download of Google's keys is replaced; the token itself is really checked.
serveKeys(keySet)

async function signIn(authorization: string) {
  const { prepare } = contentDb()
  const response = await app.request('https://studio.test/api/session', { headers: { Authorization: authorization } }, {
    ENVIRONMENT: 'production', FIREBASE_PROJECT_ID: PROJECT, CONTENT_DB: { prepare },
  } as unknown as Env)
  return response.status
}

it('leaves the check of a token to @anify/firebase-auth and refuses a user without a verified email', async () => {
  expect(await signIn(`Bearer ${await firebaseToken('alice')}`)).toBe(200)
  expect(await signIn(`Bearer ${await firebaseToken('alice', { email_verified: false })}`)).toBe(401)
})

it('gives the worlds and drafts of an account to a new one with the same verified email, but no rights beyond them', async () => {
  const { db, prepare, batch, addWorld } = contentDb('owner', 'friend', 'known')
  addWorld('mine', {})
  db.exec(`
    UPDATE users SET role = 'admin' WHERE uid = 'owner';
    INSERT INTO worlds (id, owner_uid, display_name) VALUES ('theirs', 'friend', 'theirs');
    INSERT INTO world_members (world_id, user_uid, role) VALUES ('theirs', 'owner', 'editor'), ('theirs', 'known', 'editor'), ('mine', 'known', 'editor');
    INSERT INTO module_drafts (id, kind, owner_uid) VALUES ('draft', 'room', 'owner');
    INSERT INTO module_owners (kind, module_id, owner_uid) VALUES ('room', 'pink', 'owner');
    INSERT INTO game_publisher_grants (uid) VALUES ('owner');
    INSERT INTO game_packages (upload_id, owner_uid, game_id, major, minor, patch, title, content_hash) VALUES ('${'0'.repeat(32)}', 'owner', 'g', 1, 0, 0, 'G', '${'0'.repeat(64)}');
  `)
  const visit = async (uid: string, claims: Parameters<typeof firebaseToken>[1]) => {
    const response = await app.request('https://studio.test/api/session', { headers: { Authorization: `Bearer ${await firebaseToken(uid, claims)}` } }, {
      ENVIRONMENT: 'test', FIREBASE_PROJECT_ID: PROJECT, CONTENT_DB: { prepare, batch },
    } as unknown as Env)
    return [response.status, (await response.json() as { role?: string }).role]
  }
  const owners = () => ['worlds', 'module_drafts', 'module_owners', 'game_packages'].map((table) => db.prepare(`SELECT owner_uid FROM ${table} ORDER BY rowid`).all().map(({ owner_uid }) => owner_uid).join())
  const email = 'Owner@test.invalid'
  expect(await visit('new', { email, email_verified: false })).toEqual([401, undefined])
  expect(owners()).toEqual(['owner,friend', 'owner', 'owner', 'owner'])

  // A page asks several things at once.
  expect(await Promise.all([visit('new', { email }), visit('new', { email })])).toEqual([[200, 'member'], [200, 'member']])
  expect(owners()).toEqual(['new,friend', 'new', 'new', 'owner'])
  const members = () => db.prepare('SELECT world_id, user_uid FROM world_members ORDER BY 1, 2').all().map((row) => Object.values(row).join())
  expect(members()).toEqual(['mine,known', 'theirs,known', 'theirs,new'])
  expect(db.prepare('SELECT uid FROM game_publisher_grants').all()).toEqual([{ uid: 'owner' }])

  // An account that is there already, and an editor of these worlds, takes the email over as well.
  expect(await visit('known', { email })).toEqual([200, 'member'])
  expect(owners()).toEqual(['known,friend', 'known', 'known', 'owner'])
  expect(members()).toEqual(['theirs,known'])
})
