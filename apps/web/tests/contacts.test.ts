import assert from 'node:assert/strict';
import test from 'node:test';
import type { Character } from '@anify/module-contract';
import type { ListedCharacter } from '@anify/module-contract/character';

import { splitCharacterReplyBlocksBySpeaker } from '../src/lib/codex-shell/output.ts';
import { characterThread, defaultContact, draftKey, draftOf, listContacts, partyPeople, partySpeakers } from '../src/lib/contacts.ts';

const person = (id: string, characterId?: string) => ({ id, characterId, name: `World ${id}`, greeting: 'From the world.', portrait: `/world/${id}.png` }) as Character;
const area = { x: 0, y: 0, width: 1, height: 1 };
const character = (id: string): ListedCharacter => ({
  schemaVersion: 1, id, author: 'Somebody', age: 20, name: { zh: `${id}中`, en: `${id} en` }, title: { zh: '', en: '' }, description: { zh: '', en: '' },
  greeting: { zh: '你好。', en: 'Hello.' }, face: area, figure: area, portrait: `/r2/${id}.webp`, model: null,
});

test('everybody stands in one list in the order of the published characters, with their author, and nobody comes twice', () => {
  const contacts = listContacts([person('lynn_tale', 'lynn'), person('twin', 'lynn'), person('silent'), person('old', 'gone')], [character('abe'), character('lynn'), character('odo')], 'zh');
  assert.deepEqual(contacts.map(({ key, name, greeting, portrait, author }) => [key, name, greeting, portrait, author]), [
    ['abe', 'abe中', '你好。', '/r2/abe.webp', 'Somebody'],
    ['lynn', 'World lynn_tale', '你好。', '/r2/lynn.webp', 'Somebody'],
    ['odo', 'odo中', '你好。', '/r2/odo.webp', 'Somebody'],
    // Engine has no such character any more, so the world still says how they look.
    ['gone', 'World old', 'From the world.', '/world/old.png', undefined],
  ]);
  assert.equal(listContacts([], [character('odo')], 'en')[0]!.greeting, 'Hello.');
});

test('only the choice of a draft leads to one', () => {
  assert.equal(draftOf(draftKey('abc')), 'abc');
  assert.equal(draftOf('lynn'), undefined);
  assert.equal(draftOf(null), undefined);
});

test('a person whose character is not published is offline, but nobody is while the list is unknown', () => {
  const people = [person('lynn_tale', 'gone'), person('lyra_oravia', 'lyra')];
  const contacts = listContacts(people, [character('lyra'), character('odo')], 'en');
  assert.deepEqual(contacts.map(({ key, offline }) => [key, !!offline]), [['lyra', false], ['odo', false], ['gone', true]]);
  assert.equal(defaultContact(contacts, people[0])?.key, 'lyra');
  assert.equal(defaultContact(listContacts([people[0]!], [character('odo')], 'en'), people[0])?.key, 'odo');
  assert.equal(defaultContact(contacts.slice(2), people[0]), undefined);
  const unknown = listContacts(people, undefined, 'en');
  assert.deepEqual(unknown.map(({ offline }) => offline), [false, false]);
  assert.equal(defaultContact(unknown, people[0])?.key, 'gone');
});

test('the character whom the player took along is one of the party, as the person of the world who is that character or else by the ID of the card', () => {
  const people = [person('lynn_tale', 'lynn'), person('odo')];
  const along = (id: string) => partyPeople(people, { id, name: 'Along', description: '' }, [character('odo')]).map(({ id, characterId, name, portrait }) => [id, characterId, name, portrait]);
  assert.deepEqual(along('lynn'), [['lynn_tale', 'lynn', 'World lynn_tale', '/world/lynn_tale.png'], ['odo', undefined, 'World odo', '/world/odo.png']]);
  // Somebody else of this world has the same ID, but nobody can talk to them.
  assert.deepEqual(along('odo'), [['odo', 'odo', 'Along', '/r2/odo.webp'], ['lynn_tale', 'lynn', 'World lynn_tale', '/world/lynn_tale.png']]);
  assert.equal(partyPeople(people, undefined, []), people);
});

test('an adventure with a character has a conversation of its own in every world', () => {
  assert.equal(characterThread(['lynn', 'lyra']), 'character:lynn+lyra');
  assert.equal(characterThread(['lynn'], { worldId: 'sky' }), 'character:lynn');
  assert.equal(characterThread(['lynn'], { worldId: 'sky', companion: { id: 'lynn', name: '', description: '' } }), 'character:lynn:sky');
});

test('a group reply may name its speakers by their cards, and each line goes to the right one', () => {
  const named = (id: string, zh: string, en: string) => ({ ...character(id), name: { zh, en } });
  const party = [{ ...person('guide', 'lynn'), name: 'Lynn' }, { ...person('scholar', 'lyra'), name: 'Lyra' }];
  const cards = [named('lynn', '琳·泰尔', 'Lynn Tale'), named('lyra', '莱拉·奥拉维亚', 'Lyra Oravia')];
  const split = (text: string, published = cards) => splitCharacterReplyBlocksBySpeaker(text, partySpeakers(party, published));
  assert.deepEqual(split('Lyra Oravia: Wait.\nLynn: Why?\n莱拉·奥拉维亚：听。\n琳·泰尔: 好。'), [
    { speakerId: 'scholar', text: 'Wait.' }, { speakerId: 'guide', text: 'Why?' }, { speakerId: 'scholar', text: '听。' }, { speakerId: 'guide', text: '好。' },
  ]);
  // The card of one may bear the name that the other has in this world.
  assert.deepEqual(split('Lyra: Here.\nLynn: There.', [named('lynn', '琳', 'Lyra'), named('lyra', '莱拉', 'Lynn')]), [
    { speakerId: 'scholar', text: 'Here.' }, { speakerId: 'guide', text: 'There.' },
  ]);
  assert.deepEqual(split('Lyra: Here.', []), [{ speakerId: 'scholar', text: 'Here.' }]);
});
