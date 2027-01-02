// node --test Tools/Solace/scene_text.test.ts
import assert from 'node:assert/strict';
import {globSync, readFileSync} from 'node:fs';
import {test} from 'node:test';
import {URL} from 'node:url';

const folder = new URL('../../Source/AnifyUE/Apartment/', import.meta.url);
const read = (name: string) => readFileSync(new URL(name, folder), 'utf8');

test('each Chinese text of the scene has its English, with the same blanks, and none is left over', () => {
  const table = new Map(Array.from(read('SceneText.cpp').matchAll(/\{TEXT\("(.*)"\), FText::FromString\(TEXT\("(.*)"\)\)\}/g), m => [m[1]!, m[2]!]));
  const used = new Set<string>();
  // AnifySuite.cpp holds only the line that diagnoses the character.
  for (const name of globSync('{*,UI/*}.{h,cpp}', {cwd: folder}).filter(name => !/^(SceneText|AnifySuite)\.cpp$/.test(name)))
    for (const [, text] of read(name).matchAll(/TEXT\("([^"]*\p{Script=Han}[^"]*)"\)/gu)) used.add(text!);
  assert.ok(used.size > 20);
  assert.deepEqual([...table.keys()].sort(), [...used].sort());
  for (const [chinese, english] of table) {
    assert.doesNotMatch(english, /\p{Script=Han}/u);
    assert.equal(english.includes('{0}'), chinese.includes('{0}'), english);
  }
});
