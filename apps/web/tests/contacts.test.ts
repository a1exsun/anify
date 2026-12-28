import assert from 'node:assert/strict';
import test from 'node:test';
import type { Character } from '@anify/module-contract';
import type { ListedCharacter } from '@anify/module-contract/character';

import { defaultContact, draftKey, draftOf, listContacts } from '../src/lib/contacts.ts';

const person = (id: string, characterId?: string) => ({ id, characterId, name: `World ${id}`, greeting: 'From the world.', portrait: `/world/${id}.png` }) as Character;
const area = { x: 0, y: 0, width: 1, height: 1 };
const character = (id: string): ListedCharacter => ({
  schemaVersion: 1, id, author: 'Somebody', age: 20, name: { zh: `${id}中`, en: `${id} en` }, title: { zh: '', en: '' }, description: { zh: '', en: '' },
  greeting: { zh: '你好。', en: 'Hello.' }, face: area, figure: area, portrait: `/r2/${id}.webp`,
});

test('who speaks for a person of the world is listed there alone, with the picture and the greeting of the character', () => {
  const { world, published } = listContacts([person('lynn_tale', 'lynn'), person('twin', 'lynn'), person('silent'), person('old', 'gone')], [character('lynn'), character('odo')], 'zh');
  assert.deepEqual(world.map(({ key, name, greeting, portrait }) => [key, name, greeting, portrait]), [
    ['lynn', 'World lynn_tale', '你好。', '/r2/lynn.webp'],
    // Engine has no such character any more, so the world still says how they look.
    ['gone', 'World old', 'From the world.', '/world/old.png'],
  ]);
  assert.deepEqual(published.map(({ key, characterId, name }) => [key, characterId, name]), [['odo', 'odo', 'odo中']]);
  assert.equal(listContacts([], [character('odo')], 'en').published[0]!.greeting, 'Hello.');
});

test('only the choice of a draft leads to one', () => {
  assert.equal(draftOf(draftKey('abc')), 'abc');
  assert.equal(draftOf('lynn'), undefined);
  assert.equal(draftOf(null), undefined);
});

test('a person whose character is not published is offline, but nobody is while the list is unknown', () => {
  const people = [person('lynn_tale', 'gone'), person('lyra_oravia', 'lyra')];
  const { world, published } = listContacts(people, [character('lyra'), character('odo')], 'en');
  assert.deepEqual(world.map(({ key, offline }) => [key, offline]), [['gone', true], ['lyra', false]]);
  assert.equal(defaultContact([...world, ...published], people[0])?.key, 'lyra');
  assert.equal(defaultContact(listContacts([people[0]!], [character('odo')], 'en').published, people[0])?.key, 'odo');
  assert.equal(defaultContact(world.slice(0, 1), people[0]), undefined);
  const unknown = listContacts(people, undefined, 'en');
  assert.deepEqual(unknown.world.map(({ offline }) => offline), [false, false]);
  assert.equal(defaultContact(unknown.world, people[0])?.key, 'gone');
});
