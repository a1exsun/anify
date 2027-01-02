// Which room has which apartment, from the moment it is submitted until nobody offers or publishes it there any more.
import { BUILDINGS, type Apartment, type Place } from '@anify/module-contract/place'

type Door = Omit<Apartment, 'type'>

/** Every apartment that is taken. `room` is the ID of the room in it if that belongs to the player who asks, and null for all others. */
export async function takenApartments(env: Env, uid: string): Promise<Array<Door & { room: string | null }>> {
  const { results } = await env.CONTENT_DB.prepare(
    `SELECT building, unit, owners.module_id AS room FROM module_apartments AS taken
     LEFT JOIN module_owners AS owners ON owners.kind = 'room' AND owners.module_id = taken.module_id AND owners.owner_uid = ?1`
  ).bind(uid).all<Door & { room: string | null }>()
  return [...Object.entries(BUILDINGS).map(([building, { reserved }]) => ({ building: building as Door['building'], unit: reserved, room: null })), ...results]
}

/** Takes the apartment for a room in one statement, so of two that come together one gets it. False when it belongs to another room. `pullRequest` is the one that is open for the room already. */
export async function claim(env: Env, room: string, { building, unit }: Door, pullRequest: string | null): Promise<boolean> {
  const { meta } = await env.CONTENT_DB.prepare(
    `INSERT INTO module_apartments (building, unit, module_id, pull_request) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT DO UPDATE SET pull_request = ?4, claimed_at = unixepoch() WHERE module_id = ?3`
  ).bind(building, unit, room, pullRequest).run()
  return meta.changes > 0
}

/** The pull request offers the room at this place and nowhere else. Where players get it now stays taken until that changes. */
export async function keep(env: Env, room: string, place: Place, pullRequest: string): Promise<void> {
  const { building, unit } = place.type === 'apartment' ? place : { building: null, unit: null }
  await env.CONTENT_DB.batch([
    env.CONTENT_DB.prepare('DELETE FROM module_apartments WHERE module_id = ?1 AND published = 0 AND NOT (building IS ?2 AND unit IS ?3)').bind(room, building, unit),
    env.CONTENT_DB.prepare('UPDATE module_apartments SET pull_request = IIF(building IS ?2 AND unit IS ?3, ?4, NULL), claimed_at = IIF(building IS ?2 AND unit IS ?3, unixepoch(), claimed_at) WHERE module_id = ?1').bind(room, building, unit, pullRequest),
  ])
}

/** No pull request came of the claim. */
export async function giveUp(env: Env, room: string): Promise<void> {
  await env.CONTENT_DB.prepare('DELETE FROM module_apartments WHERE module_id = ?1 AND published = 0 AND pull_request IS NULL').bind(room).run()
}

/** A pull request was closed without a merge. */
export async function release(env: Env, pullRequest: string): Promise<void> {
  await env.CONTENT_DB.batch([
    env.CONTENT_DB.prepare('DELETE FROM module_apartments WHERE pull_request = ?1 AND published = 0').bind(pullRequest),
    env.CONTENT_DB.prepare('UPDATE module_apartments SET pull_request = NULL WHERE pull_request = ?1').bind(pullRequest),
  ])
}

/**
 * Brings the list in line with the rooms that players get and with the open pull requests, because GitHub does not repeat a lost message and a submission may break off.
 * A claim of the last ten minutes may be newer than `open`, so it stays, unless its room was published since then and is gone again.
 */
export async function settle(env: Env, published: Array<Door & { room: string }>, open: string[]): Promise<void> {
  const rooms = "SELECT value ->> 'building', value ->> 'unit', value ->> 'room'"
  const over = 'claimed_at <= unixepoch() - 600 AND (pull_request IS NULL OR pull_request NOT IN (SELECT value FROM json_each(?1)))'
  await env.CONTENT_DB.batch([
    env.CONTENT_DB.prepare(`UPDATE module_apartments SET published = 0 WHERE (building, unit, module_id) NOT IN (${rooms} FROM json_each(?1))`).bind(JSON.stringify(published)),
    // What is on dev counts, also when a player was offering a room of their own there.
    env.CONTENT_DB.prepare(
      `INSERT INTO module_apartments (building, unit, module_id, published, claimed_at) ${rooms}, 1, 0 FROM json_each(?1) WHERE true
       ON CONFLICT DO UPDATE SET pull_request = IIF(module_id = excluded.module_id, pull_request, NULL), claimed_at = IIF(published, claimed_at, 0), module_id = excluded.module_id, published = 1`
    ).bind(JSON.stringify(published)),
    env.CONTENT_DB.prepare(`DELETE FROM module_apartments WHERE published = 0 AND ${over}`).bind(JSON.stringify(open)),
    env.CONTENT_DB.prepare(`UPDATE module_apartments SET pull_request = NULL WHERE ${over}`).bind(JSON.stringify(open)),
  ])
}
