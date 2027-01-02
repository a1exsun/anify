import type { Character } from '@anify/module-contract';
import type { Area, ListedCharacter } from '@anify/module-contract/character';
import { TRIAL } from '@anify/module-contract/trial';

import type { AppLanguage } from '@/i18n/types';
import type { AdventureCompanion, CoreSaveData } from '@/types/engine';

/** Somebody who can stand on the home page: a person of the world, a published character or a draft of the player. */
export interface Contact {
  /** What the choice of the player is remembered by. */
  key: string;
  /** The ID in the chat service; without it nobody can talk to them. */
  characterId?: string;
  name: string;
  greeting?: string;
  portrait?: string | null;
  /** The address of the 3D model, which the home page shows in place of the portrait. */
  model?: string | null;
  figure: Area | null;
  face: Area | null;
  /** Who this is in the world, with the outfits and the affection there. */
  person?: Character;
  /** Whether the world names a character who is not published, so that only the earlier chat can be read. */
  offline?: boolean;
  /** Who made the character, because anybody can use the name and the picture of somebody else. A draft has nobody here. */
  author?: string;
  /** Only for a draft, which its author can go on with. */
  draftId?: string;
}

/** How the draft of a character is remembered as the one on the home page. Every version of it has an ID that begins like this. */
export const draftKey = (draftId: string): string => `${TRIAL}${draftId}`;
export const draftOf = (key: string | null): string | undefined => key?.startsWith(TRIAL) ? key.slice(TRIAL.length) : undefined;

type Card = Pick<ListedCharacter, 'name' | 'greeting' | 'portrait' | 'model' | 'figure' | 'face'>;

export const cardContact = (key: string, { name, greeting, portrait, model, figure, face }: Card, language: AppLanguage): Contact =>
  ({ key, name: name[language], greeting: greeting[language], portrait, model, figure, face });

/** Whether nobody answers under this ID. Nobody is offline while `published` is not known. */
export const isOffline = (characterId: string, published: readonly ListedCharacter[] | undefined): boolean =>
  !!published && !published.some(({ id }) => id === characterId);

/** The world names a person, and the character who speaks for them brings the picture and the first words. */
export function personContact(person: Character, published: readonly ListedCharacter[] | undefined, language: AppLanguage): Contact {
  const { id, characterId, name, greeting, portrait } = person;
  const character = published?.find((candidate) => candidate.id === characterId);
  return {
    ...(character ? cardContact(id, character, language) : { greeting, portrait, figure: null, face: null }),
    key: characterId ?? id, characterId, name, person, author: character?.author, offline: !!characterId && isOffline(characterId, published),
  };
}

/** Everybody but the drafts, in the order of the published list, whoever made them. Then come the people of the world whose character is not in it. */
export function listContacts(people: readonly Character[], published: readonly ListedCharacter[] | undefined, language: AppLanguage): Contact[] {
  const named = people
    .filter(({ characterId }, index) => characterId && people.findIndex((other) => other.characterId === characterId) === index)
    .map((person) => personContact(person, published, language));
  const listed = (published ?? []).map((character) => named.find(({ characterId }) => characterId === character.id)
    ?? { ...cardContact(character.id, character, language), characterId: character.id, author: character.author });
  return [...listed, ...named.filter((contact) => !listed.includes(contact))];
}

/** Without a choice: the default of the world, or else the first who can talk. Only when nobody can, the default stands there anyway. */
export function defaultContact(contacts: readonly Contact[], defaultPerson: Character | undefined): Contact | undefined {
  const talking = contacts.filter(({ offline }) => !offline);
  return talking.find(({ person }) => person && person === defaultPerson) ?? talking[0];
}

type PartyPerson = Pick<Character, 'id' | 'characterId' | 'name' | 'aliases' | 'portrait' | 'battle'>;

/** Everybody who can be in the party of a save. The party names the character whom the player took along by the ID in the chat service, unless this world has that person. */
export function partyPeople(people: readonly Character[], companion: AdventureCompanion | undefined, published: readonly ListedCharacter[] | undefined): readonly PartyPerson[] {
  if (!companion || people.some(({ characterId }) => characterId === companion.id)) return people;
  const portrait = published?.find(({ id }) => id === companion.id)?.portrait ?? undefined;
  return [{ id: companion.id, characterId: companion.id, name: companion.name, portrait }, ...people.filter(({ id }) => id !== companion.id)];
}

/** The conversation with these characters. In an adventure with a character of the player it is one of its own, so that no story comes up at home. */
export const characterThread = (characterIds: readonly string[], save?: Pick<CoreSaveData, 'worldId' | 'companion'> | null): string =>
  ['character', characterIds.join('+'), ...save?.companion ? [save.worldId] : []].join(':');

/**
 * The names by which a model may begin the words of each member of the party. It also knows the names on the cards of the characters.
 * A name in the world goes before the same one on the card of somebody else.
 */
export function partySpeakers(party: readonly PartyPerson[], published: readonly ListedCharacter[]): { id: string; aliases: string[] }[] {
  const speakers = party.map(({ id, characterId, name, aliases = [] }) => ({ id, characterId, aliases: [name, ...characterId ? [characterId] : [], ...aliases] }));
  const taken = new Set(speakers.flatMap(({ aliases }) => aliases.map((alias) => alias.toLocaleLowerCase())));
  return speakers.map(({ id, characterId, aliases }) => {
    const card = published.find((character) => character.id === characterId);
    const added = card ? [...new Set([card.name.zh, card.name.en])].filter((name) => !taken.has(name.toLocaleLowerCase())) : [];
    for (const name of added) taken.add(name.toLocaleLowerCase());
    return { id, aliases: [...aliases, ...added] };
  });
}
