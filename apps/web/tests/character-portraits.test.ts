import assert from 'node:assert/strict';
import test from 'node:test';
import { characterPortraitOptions, selectedCharacterPortrait } from '../src/lib/characterPortraits.ts';
import type { Outfit } from '@anify/module-contract';

const character = { id: 'lynn', portrait: '/original.png' };
const outfit = (id: string, characterId: string, portrait: string): Outfit => ({
  id, characterId, portrait, thumbnail: portrait, name: id, description: '', rarity: 'common',
});

test('only the selected character images are offered, with original first and duplicate images removed', () => {
  const choices = characterPortraitOptions(character, [
    outfit('default', 'lynn', '/original.png'), outfit('uniform', 'lynn', '/uniform.png'),
    outfit('duplicate', 'lynn', '/uniform.png'), outfit('other-role', 'lyra', '/other.png'),
  ], 'Original');
  assert.deepEqual(choices.map(c => c.id), ['', 'uniform']);
  assert.equal(selectedCharacterPortrait(choices, 'uniform')?.imageUrl, '/uniform.png');
  assert.equal(selectedCharacterPortrait(choices, '')?.imageUrl, '/original.png');
  assert.equal(selectedCharacterPortrait(choices, 'other-role')?.imageUrl, '/original.png');
  assert.equal(selectedCharacterPortrait(choices, 'deleted-option')?.imageUrl, '/original.png');
});

test('blank images are omitted and thumbnail-only variants remain usable', () => {
  const thumbnailOnly = { ...outfit('thumb', 'lynn', ''), thumbnail: '/thumb.png' };
  const choices = characterPortraitOptions({ id: 'lynn' }, [outfit('blank', 'lynn', ' '), thumbnailOnly], 'Original');
  assert.deepEqual(choices.map(c => c.imageUrl), ['/thumb.png']);
  assert.deepEqual(characterPortraitOptions(null, [thumbnailOnly], 'Original'), []);
  assert.equal(selectedCharacterPortrait([], 'missing'), undefined);
});

test('an equipped static outfit does not borrow the default rig even when it shares the poster', () => {
  const original = { ...character, live2d: '/original/rig.json' };
  const choices = characterPortraitOptions(original, [
    outfit('static', 'lynn', '/original.png'),
    { ...outfit('dynamic', 'lynn', '/original.png'), live2d: '/dynamic/rig.json' },
  ], 'Original');
  assert.deepEqual(choices.map(({ id }) => id), ['', 'static', 'dynamic']);
  assert.equal(selectedCharacterPortrait(choices, 'static')?.live2d, undefined);
  assert.equal(selectedCharacterPortrait(choices, 'dynamic')?.live2d, '/dynamic/rig.json');
  assert.equal(selectedCharacterPortrait(choices, 'removed')?.live2d, '/original/rig.json');
});

test('the picture of the character takes the place of the one in the world, which no outfit offers again', () => {
  const choices = characterPortraitOptions({ id: 'lynn', portrait: '/own.webp' }, [outfit('default', 'lynn', '/original.png'), outfit('uniform', 'lynn', '/uniform.png')], 'Original', '/original.png');
  assert.deepEqual(choices.map(({ id, imageUrl }) => [id, imageUrl]), [['', '/own.webp'], ['uniform', '/uniform.png']]);
});
