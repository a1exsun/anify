import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

function read(relativePath: string): string {
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

const tasksPanelSource = read('../src/components/panels/TasksPanel.tsx');
const enSource = read('../src/i18n/resources/en.ts');
const zhSource = read('../src/i18n/resources/zh.ts');


test('The canonical quest panel uses a general tasks title', () => {
  assert.match(enSource, /tasks: 'Tasks',/);
  assert.match(zhSource, /tasks: '任务',/);
  assert.doesNotMatch(enSource, /tasks: 'Daily Tasks',/);
  assert.doesNotMatch(zhSource, /tasks: '每日任务',/);
});

test('TasksPanel exposes only Engine-backed quests and no client-authored daily claim state', () => {
  assert.match(tasksPanelSource, /t\('panel\.tasks\.heading', \{ count: activeQuests\.length \+ pendingQuestOffers\.length \}\)/);
  assert.doesNotMatch(tasksPanelSource, /useWorldTasks|worldTasks|claimedTasks|handleClaim/);
  assert.doesNotMatch(tasksPanelSource, /panel\.tasks\.tabs\.daily/);
  assert.doesNotMatch(enSource, /daily: 'Daily \(\{\{count\}\}\)'/);
  assert.doesNotMatch(zhSource, /daily: '日常 \(\{\{count\}\}\)'/);
});

test('TasksPanel dispatches quest offers and leaves completion to Engine settlement', () => {
  assert.match(tasksPanelSource, /const pendingQuestOffers = save\?\.pendingQuestOffers \?\? \[\];/);
  assert.match(tasksPanelSource, /await dispatch\(`quest\.offer-\$\{action\} \$\{questId\}`\);/);
  assert.match(tasksPanelSource, /handleQuestOffer\(offer\.id, 'accept'\)/);
  assert.match(tasksPanelSource, /handleQuestOffer\(offer\.id, 'reject'\)/);
  assert.match(tasksPanelSource, /handleQuestOffer\(offer\.id, 'shelve'\)/);

  assert.doesNotMatch(tasksPanelSource, /quest\.complete/);

});
