// The published rooms, to which the door of the apartment leads, and the published characters. Studio and scripts/publish-module.ts write them.
import { Hono } from 'hono';
import type { PublishedRoom } from '@anify/module-contract/room';
import { authMiddleware, type AuthPayload } from '../../auth.ts';
import { readCharacter } from '../../characters.ts';
import { getKvText } from '../../kv-read.ts';

const app = new Hono<{ Bindings: Env; Variables: { auth: AuthPayload } }>();

/** Everything of one kind that players get, in the order of the IDs. One that `read` cannot use is left out, so the others still reach the players. */
async function published<T>(kv: KVNamespace, prefix: 'rooms:' | 'characters:', read: (text: string, id: string) => T | null): Promise<T[]> {
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await kv.list({ prefix, cursor });
    keys.push(...page.keys.map(({ name }) => name));
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  const entries = await Promise.all(keys.sort().map((key) => getKvText(kv, key)));
  // One that was just removed may still be in the list of keys.
  return entries.flatMap((entry, index) => (entry === null ? null : read(entry, keys[index]!.slice(prefix.length))) ?? []);
}

function readRoom(text: string, id: string): PublishedRoom | null {
  try {
    return JSON.parse(text) as PublishedRoom;
  } catch {
    console.error(JSON.stringify({ code: 'ANIFY_ROOM_INVALID', roomId: id }));
    return null;
  }
}

app.get('/api/v1/rooms', authMiddleware, async (c) => c.json({ rooms: await published(c.env.WORLD_DATA, 'rooms:', readRoom) }));
/** Without the long text, which only the model reads. */
app.get('/api/v1/characters', authMiddleware, async (c) =>
  c.json({ characters: (await published(c.env.WORLD_DATA, 'characters:', readCharacter)).map(({ persona: _, ...listed }) => listed) }));

export default app;
