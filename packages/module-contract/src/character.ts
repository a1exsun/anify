// The format of a character: character.json, beside its picture portrait.webp and, if it has one, its 3D model model.glb.
import { z } from 'zod';
import { CHARACTER_LIMITS as LIMITS, MIN_AGE } from './character-limits.ts';
import { author, draftAuthor, MODULE_ID, MODULE_ID_HINT, text, word } from './room.ts';
import { TRIAL } from './trial.ts';

const NO_AGE = `must be a whole number from ${MIN_AGE}`;
const NO_AREA = 'must be { x, y, width, height } from 0 to 1 inside the portrait';
const share = z.number(NO_AREA).min(0, NO_AREA).max(1, NO_AREA);
/** Sums of rounded numbers may end a little beside 1. */
const inside = (start: number, length: number) => start + length <= 1.000001;

/** A part of the portrait, where 0 to 1 is its whole width or height and x and y are the top left corner. */
const area = z.strictObject({ x: share, y: share, width: share, height: share }, NO_AREA)
  .refine(({ x, y, width, height }) => width > 0 && height > 0 && inside(x, width) && inside(y, height), NO_AREA);
const age = z.int(NO_AGE).min(MIN_AGE, `must be at least ${MIN_AGE}`);
const texts = (kind: typeof text, length: number) => z.strictObject({ zh: kind(length), en: kind(length) });

export const character = z.strictObject({
  schemaVersion: z.literal(1),
  id: z.string().regex(MODULE_ID, MODULE_ID_HINT).refine((id) => !id.startsWith(TRIAL), `must not start with ${TRIAL}`),
  author,
  age,
  name: texts(word, LIMITS.name),
  /** Who this is in a few words, under the name. */
  title: texts(word, LIMITS.title),
  description: texts(word, LIMITS.description),
  /** The first words to a player. */
  greeting: texts(word, LIMITS.greeting),
  /** Only the model reads it, so one language is enough. */
  persona: word(LIMITS.persona),
  /** Whether the author opens the character for R18, for which its age and its portrait must both look like an adult. Without it, it is closed. */
  adult: z.boolean().optional(),
  /** The face, for a round picture. */
  face: area,
  /** The person without the empty space around, for the big picture. */
  figure: area,
});

/** What a chat needs, which goes without a portrait and an author. */
export const chatCharacter = character.extend({ author: draftAuthor, face: area.nullable(), figure: area.nullable() });

/** A character that is still being made. Whatever is there already keeps to the limits. */
export const draftCharacter = chatCharacter.extend({
  id: z.union([z.literal(''), character.shape.id]),
  age: age.nullable(),
  name: texts(text, LIMITS.name),
  title: texts(text, LIMITS.title),
  description: texts(text, LIMITS.description),
  greeting: texts(text, LIMITS.greeting),
  persona: text(LIMITS.persona),
});

export type Area = z.infer<typeof area>;
export type Character = z.infer<typeof character>;
export type ChatCharacter = z.infer<typeof chatCharacter>;
export type DraftCharacter = z.infer<typeof draftCharacter>;
/** A character as WORLD_DATA holds it, with the addresses of its portrait and its 3D model. Only one that is tried out may lack the portrait and the areas. */
export interface PublishedCharacter extends ChatCharacter { portrait: string | null; model: string | null }
/** The same as Engine lists it, without the long text for the model. */
export type ListedCharacter = Omit<PublishedCharacter, 'persona'>;

const none = () => ({ zh: '', en: '' });
export const emptyCharacter = (): DraftCharacter => ({
  schemaVersion: 1, id: '', author: '', age: null, name: none(), title: none(), description: none(), greeting: none(), persona: '', face: null, figure: null,
});
