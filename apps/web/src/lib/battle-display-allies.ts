import type { Character } from "@anify/module-contract";
import { chatCharacterId } from "./chat-character.ts";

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
  characters: readonly Character[],
): BattleDisplayAlly[] {
  const charactersById = new Map(characters.map((character) => [character.id, character]));

  return partyCharacterIds.flatMap((characterId) => {
    const character = charactersById.get(characterId);
    const chatId = chatCharacterId(character);
    if (!character || !chatId) return [];
    return [{
      id: character.id,
      name: character.name,
      characterId: chatId,
      frontPortrait: character.battle?.front ?? character.portrait,
      backPortrait: character.battle?.back ?? character.portrait,
    }];
  }).slice(0, 2);
}
