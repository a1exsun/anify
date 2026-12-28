import type { Character, Outfit } from '@anify/module-contract';

export interface CharacterPortraitOption {
  id: string;
  name: string;
  imageUrl: string;
  thumbnail: string;
  live2d?: string;
}

export function characterPortraitOptions(
  character: Pick<Character, 'id' | 'live2d'> & { portrait?: string | null } | null | undefined,
  outfits: readonly Outfit[],
  defaultName: string,
  /** The picture in the world that the one of the character replaces, which an outfit may show again. */
  replaced?: string,
): CharacterPortraitOption[] {
  if (!character) return [];
  const options: CharacterPortraitOption[] = [];
  const seen = new Set<string>();
  const original = character.portrait?.trim();
  const originalRig = character.live2d?.trim();
  if (replaced) seen.add(JSON.stringify([replaced.trim(), originalRig]));
  if (original) {
    options.push({ id: '', name: defaultName, imageUrl: original, thumbnail: original, ...(originalRig && { live2d: originalRig }) });
    seen.add(JSON.stringify([original, originalRig]));
  }
  for (const outfit of outfits) {
    if (outfit.characterId !== character.id) continue;
    const imageUrl = outfit.portrait?.trim() || outfit.thumbnail?.trim();
    const live2d = outfit.live2d?.trim();
    const key = JSON.stringify([imageUrl, live2d || undefined]);
    if (!imageUrl || seen.has(key)) continue;
    options.push({ id: outfit.id, name: outfit.name, imageUrl, thumbnail: outfit.thumbnail?.trim() || imageUrl, ...(live2d && { live2d }) });
    seen.add(key);
  }
  return options;
}

export function selectedCharacterPortrait(options: readonly CharacterPortraitOption[], selectedId?: string): CharacterPortraitOption | undefined {
  return options.find((option) => option.id === selectedId) ?? options[0];
}
