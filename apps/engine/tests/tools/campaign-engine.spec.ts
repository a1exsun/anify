import assert from 'node:assert/strict';
import test from 'node:test';

import {
  getActiveCampaignName,
  getActiveCampaignTask,
  tickCampaigns,
} from '../../src/campaign-engine.ts';
import type { Campaign } from '@anify/module-contract';
import { createDefaultStoryProgress } from '../../src/campaign-types.ts';

const campaigns: Campaign[] = [
  {
    id: 'sequel',
    title: 'The Sequel',
    summary: 'Second campaign.',
    worldview: 'A changed world.',
    presetStory: 'Continue after the gate opens.',
    presetCharacters: [],
    prerequisiteCampaignIds: ['prologue'],
    order: 2,
    tasks: [
      {
        id: 'sequel-arrival',
        title: 'Arrive Beyond',
        objective: 'Reach the far shore.',
        locationAreaId: 'far-shore',
        completionFlagKey: 'story:sequel-arrival',
      },
    ],
  },
  {
    id: 'prologue',
    title: 'The Prologue',
    summary: 'First campaign.',
    worldview: 'The old world.',
    presetStory: 'Find and open the gate.',
    presetCharacters: [],
    order: 1,
    tasks: [
      {
        id: 'find-gate',
        title: 'Find the Gate',
        objective: 'Locate the sealed gate.',
        locationAreaId: 'old-road',
        completionFlagKey: 'story:find-gate',
      },
      {
        id: 'open-gate',
        title: 'Open the Gate',
        objective: 'Break the seal.',
        locationAreaId: 'sealed-gate',
        completionFlagKey: 'story:open-gate',
        prerequisiteTaskIds: ['find-gate'],
      },
    ],
  },
];

test('campaign progression is ordered, prerequisite-gated, and idempotent', () => {
  const progress = createDefaultStoryProgress();
  const flags: Record<string, boolean> = {};

  const initial = tickCampaigns(campaigns, progress, flags);
  assert.deepEqual(initial, { completed: [], activated: ['prologue'], completedTasks: [] });
  assert.equal(progress.activeCampaignId, 'prologue');
  assert.equal(progress.campaigns.prologue?.currentTaskId, 'find-gate');
  assert.equal(progress.campaigns.sequel?.currentTaskId, null);

  flags['story:find-gate'] = true;
  const afterFind = tickCampaigns(campaigns, progress, flags);
  assert.deepEqual(afterFind, { completed: [], activated: [], completedTasks: ['find-gate'] });
  assert.equal(progress.campaigns.prologue?.currentTaskId, 'open-gate');
  assert.ok(progress.campaigns.prologue?.lastAdvancedAt);

  flags['story:open-gate'] = true;
  const afterOpen = tickCampaigns(campaigns, progress, flags);
  assert.deepEqual(afterOpen, {
    completed: ['prologue'],
    activated: ['sequel'],
    completedTasks: ['open-gate'],
  });
  assert.deepEqual(progress.completedCampaignIds, ['prologue']);
  assert.equal(progress.campaigns.prologue?.completed, true);
  assert.ok(progress.campaigns.prologue?.completedAt);
  assert.equal(progress.campaigns.sequel?.currentTaskId, 'sequel-arrival');

  flags['story:sequel-arrival'] = true;
  const finished = tickCampaigns(campaigns, progress, flags);
  assert.deepEqual(finished, {
    completed: ['sequel'],
    activated: [],
    completedTasks: ['sequel-arrival'],
  });
  assert.deepEqual(progress.completedCampaignIds, ['prologue', 'sequel']);
  assert.deepEqual(progress.completedTaskIds, ['find-gate', 'open-gate', 'sequel-arrival']);
  assert.equal(progress.activeCampaignId, null);

  assert.deepEqual(tickCampaigns(campaigns, progress, flags), {
    completed: [],
    activated: [],
    completedTasks: [],
  });
});

test('campaign lookup helpers expose only the active task context', () => {
  const progress = createDefaultStoryProgress();
  const flags: Record<string, boolean> = {};
  tickCampaigns(campaigns, progress, flags);

  assert.equal(getActiveCampaignTask(campaigns, progress)?.task.id, 'find-gate');
  assert.equal(getActiveCampaignName(campaigns, progress), 'The Prologue');

  progress.activeCampaignId = 'missing';
  assert.equal(getActiveCampaignTask(campaigns, progress), null);
  assert.equal(getActiveCampaignName(campaigns, progress), undefined);

  progress.activeCampaignId = null;
  assert.equal(getActiveCampaignTask(campaigns, progress), null);
});

test('a campaign opens once those before it are completed, whatever the order of the list', () => {
  const [sequel, prologue] = campaigns;
  const progress = createDefaultStoryProgress();
  const flags = { 'story:find-gate': true, 'story:open-gate': true };
  assert.deepEqual(tickCampaigns([{ ...sequel!, order: 1 }, { ...prologue!, order: 2 }], progress, flags).activated, ['sequel']);
  assert.equal(progress.campaigns.sequel?.currentTaskId, 'sequel-arrival');
});
