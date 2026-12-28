import type { JSONSchema7 } from '@ai-sdk/provider';
import { CHARACTER_LIMITS, MIN_AGE } from '@anify/module-contract/character-limits';

import type { AgentTool } from './agent.ts';
import { PAIRS, type Card, type Changes } from './character.ts';

/** What the AI is asked to do, before the guide of Studio. */
export const CHARACTER_INSTRUCTIONS = `You make a character for the game Anify together with a player, who sees its card and its portrait above this conversation and can change both by hand. The player knows nothing about code. Speak the language of the player, in one to three short sentences, and never mention code, tools, fields, versions, errors or issues.

Put what you invent on the card at once instead of only telling it. What you get about the card is always newer than what you remember: keep what the player wrote, unless they ask you to change it. edit_card without any field only shows the card as it is now. You do not see the portrait, but the player does. The player pays for each drawing, so without being asked never draw a second one, also not after a mistake.

Only the player can submit the character, with a button on this page that also asks for the name of the author. Only the player can open it for R18, with a switch on the card: never offer or advise it.

`;

const pair = (length: number): JSONSchema7 => ({
  type: 'object', properties: { zh: { type: 'string', maxLength: length }, en: { type: 'string', maxLength: length } }, required: ['zh', 'en'], additionalProperties: false,
});
const FIELDS: Record<string, JSONSchema7> = {
  id: { type: 'string', description: 'Lowercase words with hyphens.' },
  age: { type: 'integer', minimum: MIN_AGE },
  ...Object.fromEntries(PAIRS.map((name) => [name, pair(CHARACTER_LIMITS[name])])),
  persona: { type: 'string', maxLength: CHARACTER_LIMITS.persona },
};

/** Takes only the fields that belong to the AI. Whether the values fit is for Studio to say. */
function changesOf(input: object): Changes {
  return Object.fromEntries(Object.entries(input).flatMap(([field, value]) => {
    if (!Object.hasOwn(FIELDS, field)) throw new Error(`${field} is not a field that edit_card changes. Nothing was saved.`);
    return PAIRS.some((name) => name === field) && value !== null && typeof value === 'object'
      ? Object.entries(value).map(([language, text]) => [`${field}.${language}`, text])
      : [[field, value]];
  }));
}

/** The card for the AI, without what only the page needs. */
export const written = ({ character, portrait, issues }: Card): string =>
  JSON.stringify({ card: { ...Object.fromEntries(Object.keys(FIELDS).map((field) => [field, character[field as 'persona']])), hasPortrait: portrait !== null }, issues });

/** All that the AI can do here: the fields of this card, and one drawing at a time. */
export const characterTools = ({ edit, draw }: {
  /** Both give what the AI learns from it, and throw in words for the AI. */
  edit: (changes: Changes) => Promise<string>;
  draw: (description: string, signal?: AbortSignal) => Promise<string>;
}): Record<string, AgentTool> => ({
  edit_card: {
    description: 'Changes the named fields of the card and leaves the others. What the player changed since you last saw it stays, and you get it back. Returns the issues that still keep the player from submitting, and the whole card when somebody else changed it or when no field is named.',
    parameters: { type: 'object', properties: FIELDS, additionalProperties: false },
    run: async (input) => ({ text: await edit(changesOf(input)) }),
  },
  draw_portrait: {
    description: 'Draws a new portrait from an English description and puts it on the card in place of the old one. Costs the player money.',
    parameters: { type: 'object', properties: { description: { type: 'string', description: 'In English: the build, the face, the hair, the clothes, the pose and the style.' } }, required: ['description'], additionalProperties: false },
    // A good drawing takes minutes.
    patience: 300,
    async run({ description }, stopped) {
      if (typeof description !== 'string' || !description.trim()) throw new Error('The description is missing. Nothing was drawn.');
      return { text: await draw(description, stopped) };
    },
  },
});
