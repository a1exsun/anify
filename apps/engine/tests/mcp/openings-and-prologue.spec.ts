import assert from 'node:assert/strict';
import test from 'node:test';
import type { Prologue } from '@anify/module-contract';

import {
  anthromyth, CHECK, commit, createEnv, createSave, openAdventure, PASSAGE, player, refusal, refuseCommit, resume, scene, start,
  state, tool, UID, WOLF,
} from '../helpers/engine-env.ts';

const OPENING = {
  narrative: 'Candles gutter in the sealed archive while the decree timestamp refuses to match.',
  choices: ['Wake the night clerk', 'Slip past the grille', 'Copy the mismatch'],
};
const NO_PLAYER_YET = /The opening is saved and the player has not acted yet/u;

const QUEST = {
  id: 'cut-decree', name: 'Doubt in the Oracle', description: 'Trace the decree.', category: 'main' as const, objectives: [],
  rewards: [{ type: 'gold' as const, amount: 7 }], completionConditions: [{ type: 'flag_set' as const, target: 'decree-traced' }],
};
const COPY = { itemId: 'original-decree-copy', quantity: 1, name: 'Original Decree Copy', description: 'With the clause that was cut.' };
const STEPS: Prologue['steps'] = [
  { story: 'A clause is missing.', hint: '(Tip: accept the task.)', effects: { quest: QUEST } },
  { story: 'The copy turns up.', effects: { items: [COPY], gold: 30 } },
  { story: 'The sealed door.', effects: { picture: '/r2/intro/immersive-1.png', flags: ['decree-traced'] } },
  { story: 'The approach.', effects: { memory: { kind: 'video', asset: '/r2/intro/gen-1.mp4' } } },
  { story: 'Her gaze.', effects: { memory: { kind: 'image', asset: '/worlds/gaze.svg' } } },
  { story: 'The beast.', effects: { battle: { enemyId: WOLF } } },
  { story: 'A falling star.', hint: '(Tip: look up.)', effects: { end: true } },
];
const GUIDE = 'Nobody ever confesses.';

async function prologueEnv({ wolfHealth = 20 } = {}) {
  const world = anthromyth();
  world.world.prologue = { originAreaId: 'chaos-space', areaId: PASSAGE, opening: OPENING, guide: GUIDE, steps: STEPS };
  world.areas.push({ ...world.areas[1]!, id: 'chaos-space', name: 'Chaos Space' });
  // The prologue ends in the only town beside it that is not its origin.
  world.areas.find(({ id }) => id === PASSAGE)!.connectedAreas = ['aurora-crystal-healer', 'chaos-space'];
  world.enemies![0]!.health = wolfHealth;
  const env = createEnv({ world });
  return { env, fresh: (await createSave(env)).save };
}

const paint = (env: Env, key = 'painting', body: unknown = { active: null }) => player(env, 'POST', 'prologue', body, key);

/** The prologue with its opening on screen. */
async function openPainting(options?: { wolfHealth: number }) {
  const { env } = await prologueEnv(options);
  const { status, body } = await paint(env);
  assert.deepEqual([status, body.prologue], [200, 'resume']);
  return { env, record: body.record };
}

test('a new reality save waits in town until the player opens the painting, which commits its opening once', async () => {
  const { env, fresh } = await prologueEnv();
  assert.deepEqual([fresh.game.currentAreaId, fresh.game.adventure, fresh.game.resumeCheckpoint.stateNode, fresh.turn_log], ['chaos-space', null, 'town', []]);
  assert.equal((await player(env, 'GET', 'save')).body.prologue, 'available');
  const before = await state(env);
  for (const body of [{}, { active: {} }, { active: null, areaId: 'other' }]) assert.equal((await paint(env, 'bad', body)).status, 400);
  assert.equal((await paint(env, '')).status, 400);
  assert.deepEqual(await state(env), before);

  const clicks = await Promise.all(['one', 'two', 'one', 'later'].map((key) => paint(env, key)));
  const { version, save } = await state(env);
  assert.equal(version, before.version + 1);
  for (const { status, body } of clicks) assert.deepEqual([status, body.record.game.adventure.sessionId], [200, save!.game.adventure!.sessionId]);
  const { adventure, currentAreaId, resumeCheckpoint } = save!.game;
  assert.deepEqual([currentAreaId, resumeCheckpoint.stateNode], [PASSAGE, 'adventure.await_choice']);
  assert.deepEqual([adventure!.prologueStep, adventure!.phase, adventure!.returnTownAreaId, adventure!.choices], [0, 'active', 'chaos-space', OPENING.choices]);
  assert.deepEqual(save!.turn_log.map((entry: any) => [entry.turn, entry.narration, entry.options]), [[1, OPENING.narrative, OPENING.choices]]);
});

async function assertOpeningRunWaits(env: Env, run: string, thread: string) {
  const before = await state(env);
  for (const args of [{}, { revision: 0 }, { operation_id: 'made-up' }]) {
    const { code, message, next_step } = await refusal(env, 'roll_check', { ...CHECK, ...args }, run, thread);
    assert.deepEqual([code, next_step.tool], ['GM_AWAIT_PLAYER', undefined]);
    assert.match(message, NO_PLAYER_YET);
  }
  for (const id of [run, 'made-up']) assert.match((await refuseCommit(env, id, { gold: 5 }, run, thread)).message, NO_PLAYER_YET);
  assert.deepEqual(await state(env), before);
  // The player's own message arrives in a later run.
  const played = await tool(env, 'roll_check', CHECK, `${run}-player`, thread);
  assert.equal(played.status, 'resolved');
  await commit(env, played.operation_id, {}, `${run}-player`, thread);
  const save = (await state(env)).save as any;
  assert.equal(save.turn_log.length, before.save!.turn_log.length + 1);
}

test('the Shell run that commits an opening adds no turn, and repeats of that opening return the first result', async () => {
  const env = createEnv();
  const [run, thread] = ['opening-run', 'gm:opening'];
  await createSave(env);
  // An earlier run started the adventure and stopped before its opening; this one resumes it.
  await start(env, {}, 'stopped-run', thread);
  await resume(env, run, thread);
  const first = await commit(env, run, { narrative: 'Mist gathers.' }, run, thread);
  assert.match(first.awaiting_player, NO_PLAYER_YET);
  const saved = await state(env);
  for (const narrative of ['Mist gathers.', 'Reworded mist gathers.']) assert.deepEqual(await commit(env, run, { narrative }, run, thread), first);
  assert.deepEqual(await state(env), saved);
  await assertOpeningRunWaits(env, run, thread);
});

test('a GM run that starts the prologue only presents the opening Engine committed', async () => {
  const { env } = await prologueEnv();
  const started = await start(env, {}, 'present-run', 'gm:intro');
  assert.match(started.awaiting_player, NO_PLAYER_YET);
  assert.equal(started.prologueGuide, GUIDE);
  await assertOpeningRunWaits(env, 'present-run', 'gm:intro');
});

test('a GM run that attaches the prologue is told to present the opening, never to roll for it', async () => {
  const { env } = await openPainting();
  const attached = await resume(env, 'attach-run', 'gm:intro');
  assert.deepEqual([attached.save.game.adventure.gmThreadId, attached.save.game.adventure.phase], ['gm:intro', 'active']);
  assert.match(attached.awaiting_player, /The opening is saved\. If the player has not acted yet, reply now/u);
  const before = await state(env);
  for (const operation_id of ['attach-run', 'made-up']) {
    const error = await refuseCommit(env, operation_id, {}, 'attach-run');
    assert.deepEqual([error.code, error.next_step.tool], ['GM_AWAIT_PLAYER', undefined]);
    assert.match(error.message, /If the player has not acted yet, reply now/u);
    assert.doesNotMatch(JSON.stringify(error), /roll_check/u);
  }
  assert.deepEqual(await state(env), before);
});

test('the player\'s choice is played when the run that presented the prologue stopped before or after it reached Engine', async () => {
  const thread = 'gm:intro';
  const { env: unattached } = await openPainting();
  const { env: restarted } = await prologueEnv();
  await start(restarted, {}, 'stopped-run', thread);
  for (const env of [unattached, restarted]) {
    await resume(env, 'choice-run', thread);
    const check = await tool(env, 'roll_check', { ...CHECK, action: OPENING.choices[0] }, 'choice-run', thread);
    assert.equal(check.status, 'resolved');
    await commit(env, check.operation_id, {}, 'choice-run', thread);
    assert.equal(((await state(env)).save as any).turn_log.at(-1).player_action.choice, 1);
  }
});

test('a run that attaches the prologue while a check is unfinished still recovers and commits that turn', async () => {
  const { env } = await openPainting();
  const { operation_id } = await tool(env, 'roll_check', CHECK);
  await resume(env, 'attach-run', 'gm:intro');
  assert.equal((await tool(env, 'roll_check', CHECK, 'attach-run', 'gm:intro')).status, 'recovered');
  await commit(env, operation_id, {}, 'attach-run', 'gm:intro');
  assert.equal((await state(env)).save!.turn_log.length, 2);
});

test('a run that attaches an ordinary adventure plays the action it brought', async () => {
  const env = createEnv();
  await openAdventure(env);
  await assert.rejects(tool(env, 'roll_check', { ...CHECK, operation_id: 'opening' }), NO_PLAYER_YET, 'but the opening itself is no turn');
  await resume(env, 'player-run', 'gm:late');
  assert.equal((await tool(env, 'roll_check', CHECK, 'player-run', 'gm:late')).status, 'resolved');
});

test('an item of the GM shows only a picture of the website or one emoji', async () => {
  const env = createEnv();
  await openAdventure(env);
  const { operation_id } = await tool(env, 'roll_check', CHECK);
  const before = await state(env);
  for (const icon of ['https://pictures.test/decree.png', '//pictures.test/r2/decree.png', 'decree.png', '/decree.png', '/r2/', '/r2/web/a decree.png', '/r2/web/../decree.png']) {
    assert.match((await refuseCommit(env, operation_id, { items: [{ ...COPY, icon }] })).message, /icon must be a \/r2\/ path or a single emoji/, icon);
  }
  assert.deepEqual(await state(env), before);
  const seal = '/r2/web/v1/worlds/印章.png';
  await commit(env, operation_id, { items: [{ ...COPY, icon: '📜' }, { ...COPY, itemId: 'sealed-copy', icon: seal }] });
  const save = (await state(env)).save as any;
  assert.deepEqual(save.game.inventory.slice(-2).map(({ icon }: { icon: string }) => icon), ['📜', seal]);
});

test('Engine carries out the steps of the prologue in order, and refuses every effect that the GM adds', async () => {
  const { env, record } = await openPainting({ wolfHealth: 1 });
  const { sessionId } = record.game.adventure;
  const gold = record.game.player.gold as number;
  const game = async () => (await state(env)).save!.game;
  const media = (kind: 'image' | 'video', extra: object = {}) =>
    tool(env, `anify_generate_adventure_${kind}`, { adventure_session_id: sessionId, summary: 'The sealed door.', prompt: 'Chains over a white door.', ...extra });
  const fixedAsset = async (kind: 'image' | 'video') => (await env.ADVENTURE_MEDIA!.getByName(UID).get((await media(kind)).task_id))!.fixed_asset;
  const unlocked = async () => (await player(env, 'GET', 'save')).body.record.game.mediaUnlocked;
  /** Roll for a step, and have every commit refused that brings effects of its own. */
  const check = async (step: number) => {
    const checked = await tool(env, 'roll_check', { ...CHECK, action: 'Attack whatever comes next', action_kind: 'combat' });
    const { story, hint, effects } = STEPS[step - 1]!;
    assert.deepEqual(checked.prologueStep, { step, of: 7, story, ...(hint ? { hint } : {}), effects });
    assert.equal(checked.actionKind, 'general', 'no choice of the GM starts a battle');
    assert.equal('prologueGuide' in checked, false, 'the long guide is not repeated every turn');
    const before = await state(env);
    const choices = effects!.battle || effects!.end ? [] : scene().choices;
    for (const extra of [{ gold: 5 }, { items: [COPY] }, { questOffers: [{ ...QUEST, id: 'other' }] },
      ...(choices.length ? [] : [{ choices, battle: { enemyId: WOLF } }, { choices, adventureEnd: { reason: 'completed' } }, { choices, adventureEnd: { reason: 'death' } }])]) {
      const { code, message, next_step } = await refuseCommit(env, checked.operation_id, extra);
      assert.deepEqual([code, next_step.tool, next_step.arguments], ['GM_PROLOGUE_EFFECTS', 'anify_apply_gm_resolution', { operation_id: checked.operation_id, resolution: scene({ choices }) }]);
      for (const part of [`step ${step} of 7`, JSON.stringify(effects)]) assert.ok(message.includes(part), part);
    }
    assert.deepEqual(await state(env), before);
    return checked.operation_id as string;
  };

  const first = await check(1);
  assert.equal((await paint(env, 'pending')).status, 200);
  for (const choices of [[], ['Only one']]) assert.match((await refuseCommit(env, first, { choices })).message, /exactly three/);
  await commit(env, first, { flags: ['noticed'], relationChanges: [{ characterId: 'lynn_tale', favorability: 5 }] });
  let now = await game();
  assert.deepEqual([now.pendingQuestOffers.map(({ id }) => id), now.flags.noticed, now.narrative.characterRelations.lynn_tale?.favorability], [['cut-decree'], true, 5]);
  assert.equal((await player(env, 'POST', 'action', { command: 'quest.offer-accept cut-decree', active: null })).status, 200);

  await commit(env, await check(2), { items: [], questOffers: [] });
  now = await game();
  assert.deepEqual([now.player.gold, now.inventory.at(-1)!.itemId, now.inventory.at(-1)!.name], [gold + 30, COPY.itemId, COPY.name]);

  assert.deepEqual(await unlocked(), { image: false, video: false });
  await assert.rejects(media('video'), /unlocks the video memory/);
  await assert.rejects(media('image'), /unlocks the album memory/);
  const door = await check(3);
  await assert.rejects(commit(env, door), /needs its illustration first/);
  const illustration = await media('image', { operation_id: door });
  assert.deepEqual([illustration.status, illustration.url], ['completed', '/r2/intro/immersive-1.png']);
  await commit(env, door);
  now = await game();
  assert.deepEqual([now.dynamicQuests.completedQuestIds, now.player.gold], [['cut-decree'], gold + 37]);

  const approach = await check(4);
  await assert.rejects(media('image', { operation_id: approach }), /has no illustration/);
  await commit(env, approach);
  assert.deepEqual(await unlocked(), { image: false, video: true });
  assert.equal(await fixedAsset('video'), '/r2/intro/gen-1.mp4');
  await assert.rejects(media('image'), /unlocks the album memory/);
  await commit(env, await check(5));
  assert.deepEqual(await unlocked(), { image: true, video: true });
  assert.equal(await fixedAsset('image'), '/worlds/gaze.svg');

  // The choices that the GM wrote anyway are dropped.
  await commit(env, await check(6));
  assert.deepEqual([(await game()).adventure!.choices, (await state(env)).save!.turn_log.at(-1)!.options], [[], []]);
  const battling = await state(env);
  for (const key of ['painting', 'battle']) {
    const { body } = await paint(env, key);
    assert.deepEqual([body.prologue, body.record.game.resumeCheckpoint.stateNode], ['resume', 'battle.await_action']);
  }
  assert.deepEqual(await state(env), battling);
  for (let strike = 1; (await game()).battleState; strike += 1) {
    assert.ok(strike <= 20, 'A beast with one health must fall.');
    await tool(env, 'anify_game_action', { operation_id: `strike-${strike}`, command: `battle.attack ${WOLF}` });
  }
  await commit(env, await check(7));
  now = await game();
  assert.deepEqual([now.adventure, now.currentAreaId], [null, 'aurora-crystal-healer']);
});

test('a repeated commit, a broken run and a new conversation neither skip nor repeat a step', async () => {
  const thread = 'gm:intro';
  const { env } = await openPainting();
  const done = async () => (await state(env)).save!.game.adventure!.prologueStep;
  assert.equal((await resume(env, 'first', thread)).prologueGuide, GUIDE);
  const { operation_id } = await tool(env, 'roll_check', CHECK, 'first', thread);
  const committed = await commit(env, operation_id, {}, 'first', thread);
  assert.deepEqual(await commit(env, operation_id, {}, 'first', thread), committed);
  assert.equal(await done(), 1);
  assert.equal((await refuseCommit(env, 'second', {}, 'second', thread)).code, 'GM_CHECK_REQUIRED');

  // This run stops after its check. The next one may be in a conversation that has seen neither the guide nor the step.
  const stopped = await tool(env, 'roll_check', CHECK, 'second', thread);
  const second = { prologueStep: stopped.prologueStep, prologueGuide: GUIDE };
  assert.equal(second.prologueStep.step, 2);
  for (const { turn } of [await tool(env, 'anify_begin_operation', {}, 'third', thread), await tool(env, 'anify_pending_turn_get')]) {
    assert.deepEqual({ prologueStep: turn.prologueStep, prologueGuide: turn.prologueGuide }, second);
  }
  const recovered = await tool(env, 'roll_check', CHECK, 'fourth', thread);
  assert.deepEqual([recovered.status, recovered.operation_id, { prologueStep: recovered.prologueStep, prologueGuide: recovered.prologueGuide }], ['recovered', 'second', second]);
  assert.equal(await done(), 1);
  await commit(env, 'second', {}, 'fourth', thread);
  assert.equal(await done(), 2);
  assert.equal((await resume(env, 'fifth', thread)).prologueGuide, GUIDE);
  assert.equal((await tool(env, 'roll_check', CHECK, 'fifth', thread)).prologueStep.step, 3);
});

test('a replay starts at the first step, gives everything again but the quest, and the painting stays shut once completed', async () => {
  const { env } = await openPainting({ wolfHealth: 1 });
  const game = async () => (await state(env)).save!.game;
  const walk = async (from: number, to: number) => {
    for (let step = from; step <= to; step += 1) {
      const { operation_id, prologueStep } = await tool(env, 'roll_check', CHECK);
      assert.equal(prologueStep.step, step);
      if (prologueStep.effects.picture) {
        await tool(env, 'anify_generate_adventure_image', { adventure_session_id: (await game()).adventure!.sessionId, operation_id, summary: 'Door.', prompt: 'Door.' });
      }
      await commit(env, operation_id);
    }
  };
  await walk(1, 2);
  const gold = (await game()).player.gold;
  const home = (await tool(env, 'anify_game_action', { operation_id: 'home', command: 'adventure.return' })).save.game;
  assert.deepEqual([home.currentAreaId, home.adventure], ['chaos-space', null]);
  const started = await start(env, { operation_id: 'restart' }, undefined, 'gm:restart');
  assert.equal(started.save.turn_log[0].narration, OPENING.narrative, 'the GM presents the opening it did not write');
  const save = (await state(env)).save!;
  assert.deepEqual([save.game.adventure!.prologueStep, save.game.adventure!.gmThreadId, save.game.adventure!.phase], [0, 'gm:restart', 'active']);
  assert.deepEqual([save.turn_log.length, save.turn_log.at(-1)!.narration], [4, OPENING.narrative]);

  const replay = await tool(env, 'roll_check', CHECK);
  assert.deepEqual(replay.prologueStep, { step: 1, of: 7, story: STEPS[0]!.story, effects: {} }, 'nor does it ask the player to accept the quest');
  await commit(env, replay.operation_id);
  await walk(2, 6);
  const replayed = await game();
  assert.deepEqual([replayed.pendingQuestOffers.length, replayed.player.gold], [1, gold + 30]);
  assert.equal(replayed.inventory.filter(({ itemId }) => itemId === COPY.itemId).length, 2);
  for (let strike = 1; (await game()).battleState; strike += 1) {
    await tool(env, 'anify_game_action', { operation_id: `strike-${strike}`, command: `battle.attack ${WOLF}` });
  }
  await walk(7, 7);
  const finished = await state(env);
  const { body } = await paint(env);
  assert.deepEqual([body.prologue, body.record.game.adventure], ['completed', null]);
  assert.equal((await paint(env, 'new-click')).status, 409);
  assert.deepEqual(await state(env), finished);
});
