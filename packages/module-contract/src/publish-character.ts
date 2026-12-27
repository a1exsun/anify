// What becomes of the two files of a character when it is published or tried out. The command of Engine and the Worker of Studio both use this.
import type { z } from 'zod';
import { character, chatCharacter, draftCharacter, type ChatCharacter, type PublishedCharacter } from './character.ts';
import { MAX_PORTRAIT_BYTES, MAX_PORTRAIT_HEIGHT } from './character-limits.ts';
import { explain } from './issues.ts';
import { readPicture } from './picture.ts';
import { storedFile } from './stored-file.ts';

export const CHARACTER_FILES = ['character.json', 'portrait.webp'] as const;

/** The entry of a character in WORLD_DATA. */
export const characterKey = (id: string) => `characters:${id}`;

const check = (format: z.ZodType) => (source: unknown) => explain(format.safeParse(source).error?.issues ?? [], source, 'character');
/** What keeps a character out of a chat, or nothing. Each issue begins with its field. */
export const chatIssues = check(chatCharacter);
/** What not even a draft may hold, or nothing. */
export const draftIssues = check(draftCharacter);
const finalIssues = check(character);

/** What is wrong with the portrait, or nothing. Only its header is read, so whether the corners are empty is for the page that draws it. */
export function portraitIssues(bytes: Uint8Array): string[] {
  const { kind, size, alpha } = readPicture(bytes) ?? {};
  const issues = kind !== 'WebP' ? [`is ${kind ? `a ${kind}` : 'no'} picture; it must be a WebP`]
    : [
        ...(alpha ? [] : ['has no transparent background']),
        ...(size![1] > MAX_PORTRAIT_HEIGHT ? [`is ${size![1]} pixels high; the maximum is ${MAX_PORTRAIT_HEIGHT}`] : []),
        ...(Math.min(...size!) < 1 ? ['is empty'] : []),
      ];
  if (bytes.length > MAX_PORTRAIT_BYTES) issues.push(`is ${bytes.length} bytes; the maximum is ${MAX_PORTRAIT_BYTES}`);
  return issues.map((issue) => `portrait.webp: ${issue}`);
}

/** What keeps these files from being published as the character of this folder, or nothing. */
export function publicationIssues(folder: string, source: unknown, portrait: Uint8Array): string[] {
  const issues = finalIssues(source);
  if ((source as { id?: unknown } | null)?.id !== folder) issues.push(`id: must be the name of its folder, ${folder}`);
  return [...issues, ...portraitIssues(portrait)];
}

/** What to store for a character without issues: its portrait under a name that follows from its content, and its entry in WORLD_DATA. */
export async function publication(source: ChatCharacter, portrait?: Uint8Array<ArrayBuffer>) {
  const files = portrait ? [await storedFile('character', 'portrait.webp', portrait)] : [];
  const value: PublishedCharacter = { ...source, portrait: files[0] ? `/r2/${files[0].key}` : null };
  return { files, entry: { key: characterKey(source.id), value: JSON.stringify(value) } };
}
