import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(`src/routes/${path}.tsx`, 'utf8');

test('only Studio mounts a Gaussian scene and the player keeps chat, outfits and battle targets', () => {
  for (const route of ['__root', 'index', '_game/_trpg/explore', '_game/_trpg/battle', '_game/_trpg/explore-test']) {
    assert.doesNotMatch(read(route), /<GaussSplatting|SplatMesh|splatUrl|loadScenes|SceneModal|useSceneStore|useExploreScene/);
  }
  assert.match(read('index'), /<OutfitModal/);
  assert.match(read('index'), /<CharacterChatTranscript/);
  assert.match(read('_game/_trpg/battle'), /<InteractionPointDisplay/);
  assert.match(read('scene-editor'), /<GaussSplattingScene/);
});

test('all exploration links resolve to a single apartment without a world or scene lookup', () => {
  assert.match(read('_game/_trpg/explore-test'), /redirect\(\{ to: '\/explore'/);
  const route = read('_game/_trpg/explore');
  assert.doesNotMatch(route, /currentAreaId|sceneId|worldId|useWorld|useSceneLoader|useSearch|useStandard/);
  assert.match(route, /<UeScene adapter=/);
  assert.match(route, /!active \|\| !user/);
});
