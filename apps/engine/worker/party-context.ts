import type { CanonicalSaveRecord } from './canonical-save.ts';

/** Who the GM plays with in a running companion adventure; undefined in reality, where world characters form the party. */
export function partyContext(save: CanonicalSaveRecord) {
  const { companion, narrative, adventure } = save.game;
  if (!companion || !adventure) return undefined;
  const { name, gender, profession, other } = save.profile;
  const id = adventure.partyCharacterIds[0]!;
  return {
    player: { name, gender, profession, other },
    companion: {
      ...companion,
      // As with a character of the world: `id` is who they are in this world, and `characterId` who they are everywhere.
      id,
      characterId: companion.id,
      relation: narrative.characterRelations[id] ?? null,
    },
  };
}

const IDENTITY_HEADING = 'Party identities, for whoever appears in this scene:';

/** Image models see only the prompt, so it must carry both identities even when the GM omits them. */
export function withPartyIdentity(prompt: string, save: CanonicalSaveRecord): string {
  const party = partyContext(save);
  if (!party) return prompt;
  const { player, companion } = party;
  const traits = [player.gender, player.profession, player.other].filter(Boolean).join(', ').slice(0, 500);
  return `${prompt}\n\n${IDENTITY_HEADING}\n- Player ${player.name}${traits ? `: ${traits}` : ''}\n- ${companion.name}, the player's companion: ${companion.description}`;
}
