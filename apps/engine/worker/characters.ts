import type { PublishedCharacter } from '@anify/module-contract/character';
import { characterKey } from '@anify/module-contract/trial';
import { getKvText } from './kv-read.ts';

/**
 * What a model reads about a character: the card first, so that the age is always there, then the text of its author.
 * Null where nobody has this ID. Nothing else in Engine or Shell knows where characters come from.
 */
export async function personaOf(kv: KVNamespace, id: string): Promise<string | null> {
  const text = await getKvText(kv, characterKey(id));
  const character = text === null ? null : readCharacter(text, id);
  if (!character) return null;
  const { name, title, age, description, persona } = character;
  // Each on its own line, so that none can pretend to be another, such as the age.
  const both = ({ en, zh }: { en: string; zh: string }) => (en === zh ? en : `${en} / ${zh}`).trim().replace(/\s+/gu, ' ');
  // A stranger wrote it, and it stands between <persona> and </persona>. It must not end there and go on as the host.
  return `Name: ${both(name)}\nWho: ${both(title)}\nAge: ${age}\nAbout: ${both(description)}\n\n${persona}`.replaceAll('<', '‹');
}

/** An entry of WORLD_DATA, or null and a line in the log when it is damaged. Studio and the publication check the whole format, and this only what a chat needs. */
export function readCharacter(text: string, id: string): PublishedCharacter | null {
  const character = parsed(text, id);
  if (!character) console.warn(JSON.stringify({ code: 'ANIFY_CHARACTER_INVALID', characterId: id }));
  return character;
}

function parsed(text: string, id: string): PublishedCharacter | null {
  let value: PublishedCharacter | null;
  try { value = JSON.parse(text) as PublishedCharacter | null; } catch { return null; }
  if (value?.schemaVersion !== 1 || value.id !== id || !Number.isInteger(value.age) || value.age < 18) return null;
  const texts = [value.persona, ...[value.name, value.title, value.description].flatMap((both) => [both?.en, both?.zh])];
  return texts.every((part) => typeof part === 'string' && part.trim()) ? value : null;
}
