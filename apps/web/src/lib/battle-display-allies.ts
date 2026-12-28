import type { partyPeople } from "./contacts.ts";

export interface BattleDisplayAlly {
  id: string;
  name: string;
  /** The ID in the chat service. */
  characterId: string;
  frontPortrait?: string;
  backPortrait?: string;
}

export function buildBattleDisplayAllies(
  partyCharacterIds: readonly string[],
  characters: ReturnType<typeof partyPeople>,
): BattleDisplayAlly[] {
  const charactersById = new Map(characters.map((character) => [character.id, character]));

  return partyCharacterIds.flatMap((id) => {
    const character = charactersById.get(id);
    if (!character?.characterId) return [];
    return [{
      id: character.id,
      name: character.name,
      characterId: character.characterId,
      frontPortrait: character.battle?.front ?? character.portrait,
      backPortrait: character.battle?.back ?? character.portrait,
    }];
  }).slice(0, 2);
}
