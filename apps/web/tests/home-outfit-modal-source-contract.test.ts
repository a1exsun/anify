import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('outfit selector uses the published world and native selectable buttons without a second API or ownership gate', () => {
  const modal = read('../src/components/OutfitModal.tsx');
  assert.match(modal, /useWorld\(\)/);
  assert.match(modal, /currentWorld\?\.outfits/);
  assert.match(modal, /aria-pressed=\{selected\?\.id === option\.id\}/);
  assert.match(modal, /setEquippedOutfit\(characterId, option\.id\)/);
  assert.doesNotMatch(modal, /isOwned|loadOutfits|\/v1\/outfits/);
  const home = read('../src/routes/index.tsx');
  assert.match(home, /getEquippedOutfitId\(displayedCharacter\.id\)/);
  assert.match(home, /characterPortraitOptions\(displayedCharacter, currentWorld\?\.outfits/);
  assert.match(home, /const portrait = selectedCharacterPortrait\(portraitOptions, equippedOutfitId\);/);
  assert.match(home, /<OutfitModal characterId=\{displayedCharacter\.id\}/);
  assert.doesNotMatch(home, /equippedOutfit\?\.isOwned/);
});

test('only portrait choices are persisted and world reset clears them', () => {
  const store = read('../src/stores/outfitStore.ts');
  assert.match(store, /name: 'anify-equipped-outfit'/);
  assert.match(store, /partialize: \(state\) => \(\{ equippedByCharacter: state\.equippedByCharacter \}\)/);
  assert.doesNotMatch(store, /api|isOwned|loadOutfits/);
  assert.match(read('../src/lib/resetWorldClientState.ts'), /useOutfitStore\.setState\(\{ equippedByCharacter: \{\} \}\)/);
});
