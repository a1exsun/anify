import type { WorldMetaCharacter } from "@/types/world-metadata";

export interface BattleDisplayAlly {
  id: string;
  name: string;
  pluginId: string;
  frontPortrait?: string;
  backPortrait?: string;
}

const PLUGIN_PORTRAITS: Record<string, { front: string; back: string }> = {
  "anify-lynn": {
    front: "/assets/characters/Lynn-Tale.webp",
    back: "/assets/characters/Lynn-Tale_back.webp",
  },
  "anify-lyra": {
    front: "/assets/characters/Lyra-Oravia.webp",
    back: "/assets/characters/Lyra-Oravia_back.webp",
  },
};

export function buildBattleDisplayAllies(
  partyCharacterIds: readonly string[],
  characters: readonly WorldMetaCharacter[],
): BattleDisplayAlly[] {
  const charactersById = new Map(characters.map((character) => [character.id, character]));

  return partyCharacterIds.flatMap((characterId) => {
    const character = charactersById.get(characterId);
    const pluginId = character?.codexPluginId?.trim();
    if (!character || !pluginId) return [];
    const portraitAssets = PLUGIN_PORTRAITS[pluginId];
    return [{
      id: character.id,
      name: character.name,
      pluginId,
      frontPortrait: character.portrait ?? portraitAssets?.front,
      backPortrait: portraitAssets?.back ?? character.portrait,
    }];
  }).slice(0, 2);
}
