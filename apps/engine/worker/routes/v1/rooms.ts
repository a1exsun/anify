// The rooms that the door of the apartment leads to. Studio and scripts/publish-module.ts write them.
import { Hono } from 'hono';
import type { PublishedRoom } from '@anify/module-contract/room';
import { authMiddleware, type AuthPayload } from '../../auth.ts';
import { getKvText } from '../../kv-read.ts';

const app = new Hono<{ Bindings: Env; Variables: { auth: AuthPayload } }>();

app.get('/api/v1/rooms', authMiddleware, async (c) => {
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await c.env.WORLD_DATA.list({ prefix: 'rooms:', cursor });
    keys.push(...page.keys.map(({ name }) => name));
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  const rooms = await Promise.all(keys.sort().map((key) => getKvText(c.env.WORLD_DATA, key)));
  // A room that was just removed may still be in the list of keys.
  return c.json({ rooms: rooms.flatMap((room) => room === null ? [] : JSON.parse(room) as PublishedRoom) });
});

export default app;
