// The format of a room: room.json, beside its model room.glb and its picture preview.jpg.
import { z } from 'zod';

const word = z.string().refine((value) => value.trim() !== '', 'must not be empty');
const translated = z.strictObject({ zh: word, en: word });

export const room = z.strictObject({
  schemaVersion: z.literal(1),
  /** Short enough for the scene, whose anchor room:<id> has at most 64 characters. */
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{1,39}$/, 'must be 2-40 lowercase letters, digits or hyphens, and not start with a hyphen'),
  name: translated,
  description: translated,
  author: word,
  /** Where the player's feet are on entering, as in glTF: metres, Y up. The yaw turns around Y in degrees: 0 looks to -Z and 90 to -X. */
  spawn: z.strictObject({ position: z.tuple([z.number(), z.number(), z.number()]), yaw: z.number() }),
  /** Players walk through the nodes whose names start with one of these. */
  noCollision: z.array(word).optional(),
});

export type Room = z.infer<typeof room>;
/** A room as Engine lists it, with the addresses of its files. */
export interface PublishedRoom extends Room { model: string; preview: string }
