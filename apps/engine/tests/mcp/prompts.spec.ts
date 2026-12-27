import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCodexOutput } from '../../../web/src/lib/codex-shell/output.ts';
import { screens } from '../../src/screens/index.ts';
import { validatePromptDocuments, renderPrompt } from '../../worker/prompt-contract.ts';
import { resolvePromptReferences } from '../../worker/prompt-runtime.ts';
import { createEnv, tool } from '../helpers/engine-env.ts';
import { promptDocuments } from '../helpers/prompt-fixture.ts';

// Studio owns the wording. These tests hold only what Engine and Web depend on, and mistakes GMs have made before.
const text = (id: string) => {
  const document = promptDocuments.find((entry) => entry.id === id);
  assert.ok(document, id);
  return document.content;
};
const gmSkill = text('gm-adventure');
const prologueSkill = text('prologue');
const section = (content: string, from: string, to: string) => {
  const [start, end] = [content.indexOf(from), content.indexOf(to)];
  assert.ok(start >= 0 && end > start, from);
  return content.slice(start, end);
};

test('the gameplay reference lists exactly the commands a player has', () => {
  const listed = text('gm.reference.engine-gameplay-commands').split('\n').filter((line) => line.startsWith('- '))
    .flatMap((line) => [...line.matchAll(/`([a-z]+\.[a-z-]+)/gu)].map(([, command]) => command));
  const commands = Object.entries(screens).flatMap(([name, screen]) => Object.keys(screen).map((action) => `${name}.${action}`));
  // The Web entry transition is not offered to the GM, which starts the adventure instead.
  assert.deepEqual([...new Set(listed), 'explore.enter'].sort(), commands.sort());
});

test('Web reads every marker the GM skill shows, with the check result in the language of the save', () => {
  const { markers } = parseCodexOutput(gmSkill);
  assert.deepEqual([...new Set(markers.map(({ type }) => type))].sort(), ['ADVENTURE_END', 'BATTLE', 'CHOICES', 'ITEM_GIVE', 'SYSTEM_MESSAGE']);
  assert.match(gmSkill, /"description":"15 vs DC 14 — success\."/);
  assert.match(gmSkill, /"description":"15 对 DC 14 — 成功。"/);
});

test('the GM never rolls for an opening or an item, and never plays a companion or shows NO_REPLY', () => {
  assert.match(gmSkill, /Do not roll a D20 for this opening-only turn/);
  assert.match(gmSkill, /Use item:.*使用道具：.*require no D20/u);
  assert.match(gmSkill, /do not fabricate any party member's speech/);
  assert.match(gmSkill, /Never print `NO_REPLY`/);
});

test('immersive turns submit the next-scene illustration after the persisted check and before composing narration', () => {
  const phase = section(gmSkill, '## Immersive next-scene illustrations', '## Visible messages');
  const check = phase.indexOf('emit one commentary message');
  const image = phase.indexOf('Call `anify_generate_adventure_image` once');
  assert.ok(check >= 0 && image > check && phase.indexOf('compose the full next-stage narration') > image);
  assert.match(phase, /exact returned `operation_id`/);
  assert.match(text('adventure-image'), /Never pass `operation_id`, not even the current run's id/, 'which would turn an album memory into an illustration');
});

test('the prologue has its own short skill, which names what Engine sends and refuses and holds no story', () => {
  const routing = section(gmSkill, '## Prologue', '## Immersive next-scene illustrations');
  assert.match(routing, /Read `prologue` with `anify_prompt_get`/);
  assert.match(routing, /never author or commit another opening/);
  assert.match(gmSkill, /`save\.game\.adventure\.prologueStep` is a number/);
  assert.ok(prologueSkill.length <= 4000, String(prologueSkill.length));
  for (const field of ['prologueGuide', 'prologueStep', 'effects.picture', 'effects.items', 'effects.battle', 'effects.end', 'effects.flags']) assert.ok(prologueSkill.includes(field), field);
  assert.match(prologueSkill, /Never add `items`, `gold`, `questOffers`, `battle` or `adventureEnd`/);
  assert.match(prologueSkill, /word for word/);
  assert.match(prologueSkill, /never narrate or commit them yourself/, 'a defeat belongs to Engine');
  assert.doesNotMatch(prologueSkill, /\p{Script=Han}/u, 'the story of a world is part of the world');
});

test('published prompt contracts enforce slots, identities, references, paths and variables', () => {
  for (const mutation of [
    (docs: typeof promptDocuments) => { docs.push(docs[0]); },
    (docs: typeof promptDocuments) => { docs[0].filePath = 'skills/../../secret.md'; },
    (docs: typeof promptDocuments) => { docs.find(d => d.id === 'gm-adventure')!.filePath = 'skills/changed/SKILL.md'; },
    (docs: typeof promptDocuments) => { docs.find(d => d.id === 'gm-adventure')!.content += '\n[Reference](references/orchestration.md)'; },
    (docs: typeof promptDocuments) => { docs.find(d => d.id === 'gm-adventure')!.content += '\nSee `references/orchestration.md`.'; },
    (docs: typeof promptDocuments) => { docs.find(d => d.id === 'gm.reference.orchestration')!.content += '\n[Main](../SKILL.md#markers)'; },
    (docs: typeof promptDocuments) => { docs.find(d => d.id === 'host.turn')!.variables = []; },
    (docs: typeof promptDocuments) => { docs.find(d => d.id === 'gm-adventure')!.content = '---\nname: wrong\ndescription: Wrong\n---\nRules'; },
  ]) {
    const documents = structuredClone(promptDocuments); mutation(documents);
    assert.throws(() => validatePromptDocuments(documents, true));
  }
  const documents = structuredClone(promptDocuments);
  documents.push({ id: 'gm.new-reference', title: 'New reference', category: 'gm', content: 'New rules', filePath: 'skills/anify-gm-adventure/references/new.md', variables: [] });
  documents.find(d => d.id === 'gm-adventure')!.content += '\nNew reference: `gm.new-reference`. [Site](https://example.com/a)';
  assert.equal(validatePromptDocuments(documents, true).length, documents.length);
  assert.throws(() => renderPrompt(documents, 'host.turn', { plugins: 'gm' }));
});

test('every document that an instruction file names by ID is one that players can read', () => {
  const files = promptDocuments.filter(({ filePath }) => filePath);
  const named = files.flatMap(({ content }) => [...content.matchAll(/`((?:gm\.reference|persona)\.[a-z0-9-]+)`/gu)].map(([, id]) => id));
  assert.ok(named.length > 5);
  assert.deepEqual(named.filter((id) => !files.some((file) => file.id === id)), []);
});

test('players read the instruction files of the plugins, and every other prompt is unknown to them', async () => {
  const env = createEnv();
  const files = promptDocuments.filter(({ filePath }) => filePath).map(({ id }) => id);
  assert.deepEqual((await tool(env, 'anify_prompt_get', { ids: files })).documents.map(({ id }: { id: string }) => id), files);
  for (const { id } of promptDocuments.filter(({ filePath }) => !filePath)) {
    await assert.rejects(tool(env, 'anify_prompt_get', { ids: ['installer', id] }), new RegExp(`Unknown prompt ID "${id}"\\.`, 'u'), id);
  }
  const bundle = { revision: 1, hash: '', documents: promptDocuments };
  const words = { memory: '@anify-prompt:{"id":"host.base","variables":{}}' };
  assert.deepEqual(resolvePromptReferences(words, bundle), words);
});
