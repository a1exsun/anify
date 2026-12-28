// The published rooms, to which the door of the apartment leads, and the published characters. Studio and scripts/publish-module.ts write them.
import { Hono } from 'hono';
import type { PublishedCharacter } from '@anify/module-contract/character';
import type { PublishedRoom } from '@anify/module-contract/room';
import { authMiddleware, type AuthPayload } from '../../auth.ts';
import { getKvText } from '../../kv-read.ts';

const app = new Hono<{ Bindings: Env; Variables: { auth: AuthPayload } }>();

/** Everything of one kind that players get, in the order of the IDs. */
async function published<T>(kv: KVNamespace, prefix: 'rooms:' | 'characters:'): Promise<T[]> {
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await kv.list({ prefix, cursor });
    keys.push(...page.keys.map(({ name }) => name));
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  const entries = await Promise.all(keys.sort().map((key) => getKvText(kv, key)));
  return entries.flatMap((entry, index) => {
    // One that was just removed may still be in the list of keys.
    if (entry === null) return [];
    try {
      return JSON.parse(entry) as T;
    } catch {
      // The others still reach the players.
      console.error(JSON.stringify({ code: 'ANIFY_MODULE_UNREADABLE', key: keys[index] }));
      return [];
    }
  });
}

app.get('/api/v1/rooms', authMiddleware, async (c) => c.json({ rooms: await published<PublishedRoom>(c.env.WORLD_DATA, 'rooms:') }));
/** Without the long text, which only the model reads. */
app.get('/api/v1/characters', authMiddleware, async (c) =>
  c.json({ characters: (await published<PublishedCharacter>(c.env.WORLD_DATA, 'characters:')).map(({ persona: _, ...listed }) => listed) }));

export default app;
