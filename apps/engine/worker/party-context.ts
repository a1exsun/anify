import type { CanonicalSaveRecord } from './canonical-save.ts';

/** Who the GM plays with in a companion adventure; undefined in reality, where world characters form the party. */
export function partyContext(save: CanonicalSaveRecord) {
  const { companion, narrative } = save.game;
  if (!companion) return undefined;
  const { name, gender, profession, other } = save.profile;
  return {
    player: { name, gender, profession, other },
    companion: {
      ...companion,
      relationship: 'private companion created by this player',
      relation: narrative.characterRelations[companion.id] ?? null,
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

/** JSON.stringify replacer that keeps a private companion's profile out of logs. */
export function redactCompanion(key: string, value: unknown): unknown {
  if (key === 'companion' || key === 'party') return '[REDACTED]';
  return typeof value === 'string' ? value.split(`\n\n${IDENTITY_HEADING}`)[0] : value;
}
