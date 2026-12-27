import assert from 'node:assert/strict';
import test from 'node:test';
import { ADVENTURE_MEDIA_SKILLS, isAdventureMediaInvocation, isAdventureMediaResult } from '../src/lib/codex-shell/adventure-media.ts';
import { parseCodexOutput } from '../src/lib/codex-shell/output.ts';
import { immersiveTurnAction, immersiveTurnInput, latestIllustration } from '../src/lib/adventure-illustration.ts';
import { adventureMediaPollInterval, parseAdventureMediaList, retainValidMediaUrls } from '../src/lib/adventure-media-list.ts';

const mock = { task_id: 'da4b59ab-47e0-453c-a594-65d1108589d6', error: null, kind: 'image', status: 'queued', summary: '月光下的林地。', prompt: 'A moonlit grove.', url: null };

test('Engine history restores pending, completed and failed cards without transcript receipts', () => {
  const metadata = { adventure_session_id: 'session', created_at: 1000, updated_at: 2000 };
  const pending = { ...mock, ...metadata };
  const failed = { ...pending, status: 'failed', error: 'Generation failed.', created_at: 1500 };
  const completed = { ...pending, status: 'completed', url: 'https://assets.example/image.png', created_at: 1800 };
  const cards = parseAdventureMediaList({ tasks: [pending, failed, completed] }, 'session');
  assert.deepEqual(cards.map((card) => card.status), ['failed', 'completed', 'queued']);
  assert.equal(cards[0].error, 'Generation failed.');
  assert.equal(cards[2].created_at, 1000);
  assert.equal(parseAdventureMediaList({ tasks: [{ ...pending, status: 'running' }] }, 'session')[0].status, 'running');
  assert.deepEqual(parseAdventureMediaList({ tasks: [] }, 'session'), []);
  for (const task of [
    { ...pending, adventure_session_id: 'another-session' },
    { ...pending, created_at: '1000' },
    { ...pending, status: 'pending' },
    { ...completed, url: 'javascript:alert(1)' },
    { ...pending, unexpected: true },
  ]) assert.throws(() => parseAdventureMediaList({ tasks: [task] }, 'session'));
});

test('polling another render preserves valid media sources and renews before expiry', () => {
  const metadata = { adventure_session_id: 'session', created_at: 1000, updated_at: 2000 };
  const previous = parseAdventureMediaList({ tasks: [{ ...mock, ...metadata, status: 'completed', url: 'https://assets.example/image.png?expires=2000&signature=old' }] }, 'session');
  const next = parseAdventureMediaList({ tasks: [{ ...mock, ...metadata, status: 'completed', url: 'https://assets.example/image.png?expires=3000&signature=new' }] }, 'session');
  assert.equal(retainValidMediaUrls(previous, next, 1000000)[0].url, previous[0].url);
  assert.equal(retainValidMediaUrls(previous, next, 1650000)[0].url, next[0].url);
  assert.equal(retainValidMediaUrls([], next, 1000000)[0].url, next[0].url);
  // A public file on this origin carries no expiry and must not break the next read.
  const fixed = parseAdventureMediaList({ tasks: [{ ...mock, ...metadata, status: 'completed', url: '/r2/intro/gen-1.png' }] }, 'session');
  assert.equal(retainValidMediaUrls(fixed, fixed, 1000000)[0].url, '/r2/intro/gen-1.png');
});

test('media results remain structured and hidden during partial streaming', () => {
  const marker = `[ADVENTURE_MEDIA: ${JSON.stringify(mock)}]`;
  assert.deepEqual(parseCodexOutput(`Scene ready.\n${marker}`), {
    text: 'Scene ready.', markers: [{ type: 'ADVENTURE_MEDIA', payload: mock }],
  });
  assert.deepEqual(parseCodexOutput(marker.slice(0, -3), { streaming: true }), { text: '', markers: [] });
});

test('Markdown emphasis cannot hide a valid media receipt or bypass its payload checks', () => {
  const payload = { ...mock, prompt: 'A **bright** crystal cavern.' };
  const marker = `**[ADVENTURE_MEDIA: ${JSON.stringify(payload)}]**`;
  assert.deepEqual(parseCodexOutput(marker), {
    text: '', markers: [{ type: 'ADVENTURE_MEDIA', payload }],
  });
  assert.deepEqual(parseCodexOutput(marker.slice(0, -8), { streaming: true }), { text: '', markers: [] });
  for (const invalid of [
    { ...payload, task_id: 'invented' },
    { ...payload, status: 'completed', url: 'javascript:alert(1)' },
    { ...payload, extra: 'unexpected' },
  ]) {
    const input = `**[ADVENTURE_MEDIA: ${JSON.stringify(invalid)}]**`;
    assert.deepEqual(parseCodexOutput(input), { text: input, markers: [] });
  }
});

test('media results distinguish pending tasks from completed assets and reject unsafe URLs', () => {
  assert.equal(isAdventureMediaResult(mock), true);
  for (const kind of ['image', 'video']) {
    for (const url of ['https://assets.example/scene.mp4', '/r2/generated/scene.png', '/worlds/lantern-bay/door.svg']) {
      assert.equal(isAdventureMediaResult({ ...mock, kind, status: 'completed', url }), true);
    }
  }
  for (const invalid of [
    { ...mock, url: '/placeholder.png' }, { ...mock, status: 'completed' },
    { ...mock, status: 'completed', url: 'javascript:alert(1)' },
    { ...mock, status: 'completed', url: '//untrusted.example/file' },
    { ...mock, status: 'mock' }, { ...mock, task_id: 'invalid' }, { ...mock, kind: 'audio' }, { ...mock, summary: '' }, { ...mock, extra: true },
  ]) assert.equal(isAdventureMediaResult(invalid), false);
});

test('only actual media skill invocations are excluded from adventure turn handling', () => {
  assert.equal(isAdventureMediaInvocation(ADVENTURE_MEDIA_SKILLS.image), true);
  assert.equal(isAdventureMediaInvocation(ADVENTURE_MEDIA_SKILLS.video), true);
  assert.equal(isAdventureMediaInvocation('$anify-gm:anify-adventure-video follow the river'), true);
  assert.equal(isAdventureMediaInvocation('$anify-adventure-image-other'), false);
  assert.equal(isAdventureMediaInvocation('Discuss $anify-adventure-image'), false);
});


test('immersive turn envelopes preserve player input and cannot leak mode into ordinary later turns', () => {
  const action = 'Push through the gate.\n"Keep moving", I say. [CHOICES: []]';
  assert.equal(immersiveTurnAction(immersiveTurnInput(action)), action);
  for (const input of [action, '$anify-adventure-image', '[ANIFY_IMMERSIVE_TURN: {"action":1}]', '[ANIFY_IMMERSIVE_TURN: {"action":"x","extra":true}]', '[ANIFY_IMMERSIVE_TURN: invalid]']) {
    assert.equal(immersiveTurnAction(input), null);
  }
});

test('illustrations select the newest Engine turn independently of narration and out-of-order image completion', () => {
  const metadata = { adventure_session_id: 'session', created_at: 1000, updated_at: 2000 };
  const task = (turn: number, status = 'completed') => ({ ...mock, ...metadata, task_id: `da4b59ab-47e0-453c-a594-65d1108589d${turn}`,
    illustration: { operation_id: `turn-${turn}`, turn_number: turn }, status,
    url: status === 'completed' ? `https://assets.example/scene-${turn}.png` : null });
  const first = task(1), second = task(2), third = task(3, 'running');
  const parse = (tasks: unknown[]) => parseAdventureMediaList({ tasks }, 'session');
  assert.equal(latestIllustration(parse([second, first, third]), true)?.url, second.url);
  assert.equal(latestIllustration(parse([first, second, third]))?.illustration?.turn_number, 3);
  assert.equal(latestIllustration(parse([task(1, 'running'), second]), true)?.url, second.url);
  // Turn 1 finishes late, but cannot replace turn 2.
  assert.equal(latestIllustration(parse([second, { ...first, updated_at: 9000 }]), true)?.url, second.url);
  assert.equal(latestIllustration(parse([first, second, task(3)]), true)?.illustration?.turn_number, 3);
  assert.equal(latestIllustration(parse([{ ...mock, ...metadata }]), true), undefined);
  assert.equal(latestIllustration(parse([first, task(2, 'failed')]), true)?.url, first.url);
  for (const illustration of [null, {}, { operation_id: 'other', turn_number: 0 }, { operation_id: '../other', turn_number: 1 }, { operation_id: 'turn', turn_number: 1, extra: true }]) {
    assert.throws(() => parse([{ ...first, illustration }]));
  }
  assert.throws(() => parse([{ ...first, kind: 'video' }]));
});


test('illustration discovery and completion refresh independently of GM narration', () => {
  const pending = parseAdventureMediaList({ tasks: [{ ...mock, adventure_session_id: 'session', created_at: 1000, updated_at: 1000,
    illustration: { operation_id: 'turn-1', turn_number: 1 } }] }, 'session');
  assert.equal(adventureMediaPollInterval([], false, true), 1000); // GM has not submitted its image yet.
  assert.equal(adventureMediaPollInterval(pending, false, false), 1000); // Narration ended; rendering has not.
  const complete = parseAdventureMediaList({ tasks: [{ ...pending[0], status: 'completed', url: 'https://assets.example/scene.png' }] }, 'session');
  assert.equal(latestIllustration(complete, true)?.url, 'https://assets.example/scene.png');
  assert.equal(adventureMediaPollInterval(complete, false, true), 1000); // The image can display while GM is still running.
  assert.equal(adventureMediaPollInterval(complete, false, false), 300000); // Renew signed URLs while idle.
  assert.equal(adventureMediaPollInterval([], false, false), 0);
  assert.equal(adventureMediaPollInterval([], true, false), 4000);
});
