import assert from 'node:assert/strict';
import { test } from 'node:test';

import { emptyCharacter } from '@anify/module-contract/character';
import { characterModelIssues } from '@anify/module-contract/check-character-model';
import { chatIssues, draftIssues } from '@anify/module-contract/publish-character';

import { CARDS } from '../../../tools/local/character-script.ts';
import { figureParts, pack } from '../../../packages/module-contract/tests/sample.ts';
import { cardProblemsOf, ChangedElsewhere, modelProblemsOf, saveChanges, valuesOf, withChanges, type Card, type Changes } from '../src/create/character.ts';
import { characterTools, written } from '../src/create/character-tools.ts';
import { faceIn, portraitPart } from '../src/lib/portrait-part.ts';

const card = (version: number, changes: Changes = {}): Card => ({ version, character: withChanges(emptyCharacter(), changes), portrait: null, model: null, issues: [], trial: false });
const refusal = (error: string) => Object.assign(new Error(error), { payload: { error } });

/** What edit_card would save. */
async function changesOf(input: object): Promise<Changes> {
  let changes: Changes = {};
  await characterTools({ edit: async (made) => { changes = made; return ''; }, draw: async () => '' }).edit_card!.run(input);
  return changes;
}

test('a change that comes too late is saved on top of the newer card, one language at a time', async () => {
  let stored = card(4, { 'name.zh': '旧名', 'name.en': 'Changed on another page', age: 30 });
  const writes: number[] = [];
  const saved = await saveChanges({
    read: async () => stored,
    async write(version, character) {
      writes.push(version);
      if (version !== stored.version) throw refusal('stale');
      return stored = { ...stored, version: version + 1, character };
    },
  }, card(3, { 'name.zh': '旧名', 'name.en': 'Old' }), { 'name.zh': '新名' }, [{ 'name.zh': '旧名' }]);
  assert.deepEqual(writes, [3, 4]);
  assert.deepEqual([saved.version, saved.character.name, saved.character.age], [5, { zh: '新名', en: 'Changed on another page' }, 30]);
});

test('what changed elsewhere since somebody began is not overwritten, wherever it is noticed', async () => {
  const long = card(4, { persona: 'A long text from the tablet' });
  const face = { x: 0.1, y: 0.2, width: 0.3, height: 0.4 };
  const save = (from: Card, changes: Changes, ...known: Changes[]) => saveChanges({
    read: async () => long,
    write: async (version, character) => { if (version !== 4) throw refusal('stale'); return { ...long, character }; },
  }, from, changes, known);
  for (const from of [card(3), long]) {
    await assert.rejects(save(from, { persona: 'short', age: 20 }, { persona: '', age: null }), (error: ChangedElsewhere) => {
      assert.deepEqual([error.fields, error.card], [['persona'], long]);
      return true;
    });
  }
  // The same words in both places, and an area whose numbers come in another order, are no clash.
  await save(card(3), { persona: 'A long text from the tablet' }, { persona: '' });
  // Nor is what this page may have saved itself, when the answer got lost.
  await save(card(3), { persona: 'A long text from the tablet!' }, { persona: '' }, { persona: 'A long text from the tablet' });
  const { x, y, width, height } = face;
  await save({ ...long, character: withChanges(long.character, { face: { height, width, y, x } }) }, { face: { ...face, x: 0.5 } }, { face });
  assert.deepEqual(valuesOf(withChanges(emptyCharacter(), { 'name.en': 'Lamp', face }), ['name.en', 'face']), { 'name.en': 'Lamp', face });
});

test('a change is tried only twice, and other refusals not again', async () => {
  for (const [code, times] of [['stale', 2], ['character', 1], ['busy', 1]] as const) {
    let writes = 0;
    await assert.rejects(saveChanges({ read: async () => card(9), write: async () => { writes += 1; throw refusal(code); } }, card(1), { age: 20 }, [{ age: null }]), { message: code });
    assert.equal(writes, times);
  }
});

test('the AI reaches only the fields of the card that are its own', async () => {
  assert.deepEqual(await changesOf({ age: 20, name: { zh: '灯', en: 'Lamp' } }), { age: 20, 'name.zh': '灯', 'name.en': 'Lamp' });
  const saved: Changes[] = [];
  const { edit_card: edit } = characterTools({ edit: async (changes) => { saved.push(changes); return 'ok'; }, draw: async () => 'ok' });
  for (const field of ['author', 'adult', 'figure', 'schemaVersion', 'portrait', 'toString']) await assert.rejects(async () => edit!.run({ age: 20, [field]: 'x' }), new RegExp(`^Error: ${field} is not a field`));
  assert.deepEqual(saved, []);
  // Whatever else is wrong with a value, Studio refuses it.
  for (const wrong of [{ name: 'Lamp' }, { name: null }, { name: { fr: 'Lampe' } }, { name: ['Lamp'] }, { age: '20' }, { age: 17 }, { id: 'draft-lamp' }]) {
    assert.notDeepEqual(draftIssues(withChanges(emptyCharacter(), await changesOf(wrong))), [], JSON.stringify(wrong));
  }
});

test('a drawing needs a description', async () => {
  const drawn: string[] = [];
  const { draw_portrait: draw } = characterTools({ edit: async () => '', draw: async (description) => { drawn.push(description); return ''; } });
  await assert.rejects(draw!.run({ description: ' ' }), /missing/);
  await draw!.run({ description: 'A sailor' });
  assert.deepEqual(drawn, ['A sailor']);
});

test('the AI sees its fields and whether there is a portrait, but neither its address nor the author', () => {
  const text = written({ ...card(2, { persona: 'You are Mo.' }), portrait: 'https://studio.test/portrait.webp', issues: ['age: is required'] });
  assert.deepEqual(Object.keys(JSON.parse(text).card), ['id', 'age', 'name', 'title', 'description', 'greeting', 'persona', 'hasPortrait']);
  assert.doesNotMatch(text, /studio\.test/);
});

test('the issues of Studio become words for the player', () => {
  assert.deepEqual(cardProblemsOf(chatIssues(emptyCharacter())), ['id', 'age', 'name', 'title', 'description', 'greeting', 'persona']);
  assert.deepEqual(cardProblemsOf(['portrait.webp: is missing. Draw one', 'figure: must be', 'face: must be', 'character.json: holds an email address; remove it', 'something new']), ['portrait', 'face', 'email', 'detail']);
});

test('what is wrong with a 3D model becomes words for the player too', () => {
  const problems = (change: (parts: ReturnType<typeof figureParts>) => void) => {
    const parts = figureParts();
    change(parts);
    return modelProblemsOf(characterModelIssues(pack(parts)));
  };
  assert.deepEqual(modelProblemsOf(characterModelIssues(Buffer.alloc(9_000_000))), ['large']);
  assert.deepEqual(modelProblemsOf(['model.glb: holds an email address; remove it']), ['email']);
  assert.deepEqual(problems(({ gltf }) => { gltf.buffers[0].uri = 'body.bin'; }), ['file']);
  assert.deepEqual(problems(({ gltf }) => { gltf.extensionsUsed = ['KHR_draco_mesh_compression']; }), ['extension']);
  assert.deepEqual(problems(({ gltf }) => { gltf.accessors[3].count = 600_000; }), ['heavy', 'damaged']);
  assert.deepEqual(problems(({ gltf }) => { gltf.images[0].bufferView = 0; }), ['picture']);
  assert.deepEqual(problems(({ gltf }) => { gltf.skins[0].joints = [9]; }), ['damaged']);
  assert.deepEqual(cardProblemsOf(['model.glb: shows nothing']), ['model']);
});

test('the fixed script makes a card that is ready for a chat', async () => {
  let made = emptyCharacter();
  for (const { name, input } of CARDS.flat()) if (name === 'edit_card') made = withChanges(made, await changesOf(input));
  assert.deepEqual(chatIssues(made), []);
});

test('the box around the head and the face lead to each other, and the face stays inside the portrait', () => {
  const picture = { width: 1000, height: 1500 };
  const box = { x: 400, y: 100, width: 320, height: 320 };
  const back = portraitPart(picture, 'head', null, faceIn(picture, box));
  for (const side of ['x', 'y', 'width', 'height'] as const) assert.ok(Math.abs(back[side] - box[side]) < 1e-6);
  for (const at of [{ x: -900, y: -900 }, { x: 5000, y: 5000 }]) {
    const face = faceIn(picture, { ...at, width: 320, height: 320 });
    assert.deepEqual(draftIssues({ ...emptyCharacter(), face }), []);
  }
});
