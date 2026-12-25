import assert from 'node:assert/strict';
import test from 'node:test';
import { codexProgressActivity } from '../src/lib/codex-shell/progress.ts';
import { en } from '../src/i18n/resources/en.ts';
import { zh } from '../src/i18n/resources/zh.ts';

test('unknown tool identifiers never become player-facing text', () => {
  assert.equal(codexProgressActivity({ phase: 'tool', state: 'in_progress', tool: 'private_custom_tool' }), 'tool');
  assert.equal(codexProgressActivity({ phase: 'tool', state: 'in_progress', tool: 'anify_save_get' }), 'readSave');
  assert.equal(codexProgressActivity({ phase: 'tool', state: 'in_progress', tool: 'roll_check' }), 'rollCheck');
  assert.equal(codexProgressActivity({ phase: 'thinking', state: 'in_progress' }), 'thinking');
});

test('both languages cover all visible progress activities and states', () => {
  assert.deepEqual(Object.keys(en.adventure.progress.activities), Object.keys(zh.adventure.progress.activities));
  for (const language of [en, zh]) {
    for (const state of ['in_progress', 'completed', 'failed'] as const) assert.ok(language.adventure.progress[state].includes('{{activity}}'));
  }
});
