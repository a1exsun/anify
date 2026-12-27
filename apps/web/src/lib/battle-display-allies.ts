import type { Character } from "@anify/module-contract";

export interface BattleDisplayAlly {
  id: string;
  name: string;
  pluginId: string;
  frontPortrait?: string;
  backPortrait?: string;
}

export function buildBattleDisplayAllies(
  partyCharacterIds: readonly string[],
  characters: readonly Character[],
): BattleDisplayAlly[] {
  const charactersById = new Map(characters.map((character) => [character.id, character]));

  return partyCharacterIds.flatMap((characterId) => {
    const character = charactersById.get(characterId);
    const pluginId = character?.codexPluginId?.trim();
    if (!character || !pluginId) return [];
    return [{
      id: character.id,
      name: character.name,
      pluginId,
      frontPortrait: character.battle?.front ?? character.portrait,
      backPortrait: character.battle?.back ?? character.portrait,
    }];
  }).slice(0, 2);
}
