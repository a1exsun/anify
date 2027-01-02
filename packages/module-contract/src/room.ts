// The format of a room: room.json, beside its model room.glb and its picture preview.jpg.
import { z } from 'zod';

/** The ID of a room, a world or a character, which is also the name of its folder. */
export const MODULE_ID = /^[a-z0-9][a-z0-9-]{1,39}$/;
export const MODULE_ID_HINT = 'must be 2-40 lowercase letters, digits or hyphens, and not start with a hyphen';

export const text = (length: number) => z.string().max(length, `must have at most ${length} characters`);
export const word = (length: number) => text(length).refine((value) => value.trim() !== '', 'must not be empty');
const [NAME, DESCRIPTION] = [80, 500];
/** Who made a module, whom the licence CC BY 4.0 wants named. */
export const author = word(NAME);
/** The same in a draft, where it may still be empty. */
export const draftAuthor = text(NAME);

/** For a check before the player signs: whoever submits in the game gives the name only then. */
export const signed = <T extends object>(module: T) => ({ ...module, author: (module as { author?: unknown }).author || '-' });

export const room = z.strictObject({
  schemaVersion: z.literal(1),
  /** Short enough for the scene, whose anchor room:<id> has at most 64 characters. room:new is the place in the apartment where the player starts to make a scene. */
  id: z.string().regex(MODULE_ID, MODULE_ID_HINT).refine((id) => id !== 'new', 'must not be "new"'),
  name: z.strictObject({ zh: word(NAME), en: word(NAME) }),
  description: z.strictObject({ zh: word(DESCRIPTION), en: word(DESCRIPTION) }),
  author,
  /** Where the player's feet are on entering, as in glTF: metres, Y up. The yaw turns around Y in degrees: 0 looks to -Z and 90 to -X. */
  spawn: z.strictObject({ position: z.tuple([z.number(), z.number(), z.number()]), yaw: z.number() }),
  /** Players walk through the nodes whose names start with one of these. */
  noCollision: z.array(word(NAME)).max(100, 'must have at most 100 entries').optional(),
});

/** A room that is still being made, whose texts may be empty. */
export const draftRoom = room.extend({
  name: z.strictObject({ zh: text(NAME), en: text(NAME) }),
  description: z.strictObject({ zh: text(DESCRIPTION), en: text(DESCRIPTION) }),
  author: draftAuthor,
});

export type DraftRoom = z.infer<typeof draftRoom>;
export type Room = z.infer<typeof room>;
/** A room as Engine lists it, with the addresses of its files. */
export interface PublishedRoom extends Room { model: string; preview: string }
