import assert from 'node:assert/strict';
import test from 'node:test';
import { en } from '../../../web/src/i18n/resources/en.ts';
import { zh } from '../../../web/src/i18n/resources/zh.ts';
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
const campaignZero = text('campaign-zero');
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
  assert.match(gmSkill, /do not fabricate Lynn, Lyra/);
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

test('Campaign 0 has its own skill, which keeps the steps and features that Engine enforces', () => {
  const routing = section(gmSkill, '## Campaign 0', '## Immersive next-scene illustrations');
  assert.match(routing, /\(\.\.\/anify-campaign-zero\/SKILL\.md\)/);
  assert.match(routing, /never author or commit another opening/);
  assert.deepEqual(campaignZero.match(/^### Steps? [\d–]+/gmu), ['### Steps 1–3', '### Steps 4–6', '### Step 7', '### Step 8', '### Step 9', '### Step 10']);
  for (const feature of ['original-oracle-decree-copy', '`"gold": 120`', '`"showcase": "illustration"`', '`"showcase": "video"`', '`"showcase": "image"`', '"enemyId": "corrupted-forest-wolf"', '"flagsSet": ["campaign-zero-falling-star", "campaign-zero-oracle-doubt-traced"]']) {
    assert.ok(campaignZero.includes(feature), feature);
  }
  // The quest of step 1 completes on a flag that step 7 sets.
  assert.match(section(campaignZero, '### Steps 1–3', '### Steps 4–6'), /"completionConditions": \[\{ "type": "flag_set", "target": "campaign-zero-oracle-doubt-traced" \}\]/);
  assert.match(section(campaignZero, '### Step 7', '### Step 8'), /`"flags": \["campaign-zero-oracle-doubt-traced"\]`/);
  assert.match(campaignZero, /never commit a `death` ending/);
  // The hints send the player to these buttons of Web, so both must have the same names.
  for (const { enableImmersiveMode, disableImmersiveMode, video, image } of [zh, en].map((texts) => texts.adventure.page.quickActions)) {
    for (const control of [enableImmersiveMode, disableImmersiveMode, video, image]) {
      assert.ok(campaignZero.toLowerCase().includes(control.toLowerCase()), control);
    }
  }
});

test('published prompt contracts enforce slots, identities, references, paths and variables', () => {
  for (const mutation of [
    (docs: typeof promptDocuments) => { docs.push(docs[0]); },
    (docs: typeof promptDocuments) => { docs[0].filePath = 'skills/../../secret.md'; },
    (docs: typeof promptDocuments) => { docs.find(d => d.id === 'gm-adventure')!.filePath = 'skills/changed/SKILL.md'; },
    (docs: typeof promptDocuments) => { docs.find(d => d.id === 'gm-adventure')!.content += '\n[Missing](references/missing.md)'; },
    (docs: typeof promptDocuments) => { docs.find(d => d.id === 'host.turn')!.variables = []; },
    (docs: typeof promptDocuments) => { docs.find(d => d.id === 'gm-adventure')!.content = '---\nname: wrong\ndescription: Wrong\n---\nRules'; },
  ]) {
    const documents = structuredClone(promptDocuments); mutation(documents);
    assert.throws(() => validatePromptDocuments(documents, true));
  }
  const documents = structuredClone(promptDocuments);
  documents.push({ id: 'gm.new-reference', title: 'New reference', category: 'gm', content: 'New rules', filePath: 'skills/anify-gm-adventure/references/new.md', variables: [] });
  documents.find(d => d.id === 'gm-adventure')!.content += '\n[New reference](references/new.md)';
  assert.equal(validatePromptDocuments(documents, true).length, documents.length);
  assert.throws(() => renderPrompt(documents, 'host.turn', { plugins: 'gm' }));
});

test('players read the instruction files of the plugins, and every other prompt is unknown to them', async () => {
  const env = createEnv();
  const files = promptDocuments.filter(({ filePath }) => filePath).map(({ id }) => id);
  assert.deepEqual((await tool(env, 'anify_prompt_get', { ids: files })).documents.map(({ id }: { id: string }) => id), files);
  for (const { id } of promptDocuments.filter(({ filePath }) => !filePath)) {
    await assert.rejects(tool(env, 'anify_prompt_get', { ids: ['installer', id] }), /Unknown prompt ID/u, id);
  }
  const bundle = { revision: 1, hash: '', documents: promptDocuments };
  const words = { memory: '@anify-prompt:{"id":"host.base","variables":{}}' };
  assert.deepEqual(resolvePromptReferences(words, bundle), words);
});
