import assert from 'node:assert/strict';
import test from 'node:test';

import {
  anthromyth, CHECK, commit, createEnv, createSave, openAdventure, PASSAGE, player, refusal, refuseCommit, resume, scene, start,
  state, tool, UID, WOLF,
} from '../helpers/engine-env.ts';

const OPENING = {
  narrative: 'Candles gutter in the sealed archive while the decree timestamp refuses to match.',
  choices: ['Wake the night clerk', 'Slip past the grille', 'Copy the mismatch'],
};
const NO_PLAYER_YET = /The opening is saved and the player has not acted yet/u;

async function campaignZeroEnv({ wolfHealth = 20 } = {}) {
  const world = anthromyth();
  world.world.campaignZero = { originAreaId: 'chaos-space', areaId: PASSAGE, opening: OPENING };
  world.areas.push({ ...world.areas[1]!, id: 'chaos-space', name: 'Chaos Space' });
  world.areas.find(({ id }) => id === PASSAGE)!.connectedAreas.push('chaos-space');
  world.enemies![0]!.health = wolfHealth;
  const env = createEnv({ world });
  return { env, fresh: (await createSave(env)).save };
}

const paint = (env: Env, key = 'painting', body: unknown = { active: null }) => player(env, 'POST', 'prologue', body, key);

/** Campaign 0 with its opening on screen. */
async function openPainting(options?: { wolfHealth: number }) {
  const { env } = await campaignZeroEnv(options);
  const { status, body } = await paint(env);
  assert.deepEqual([status, body.prologue], [200, 'resume']);
  return { env, record: body.record };
}

test('a new reality save waits in town until the player opens the painting, which commits its opening once', async () => {
  const { env, fresh } = await campaignZeroEnv();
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
  assert.deepEqual([adventure!.campaignZero, adventure!.phase, adventure!.returnTownAreaId, adventure!.choices], [true, 'active', 'chaos-space', OPENING.choices]);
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
  await commit(env, played.operation_id, { gold: 5 }, `${run}-player`, thread);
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

test('a GM run that starts Campaign 0 only presents the opening Engine committed', async () => {
  const { env } = await campaignZeroEnv();
  assert.match((await start(env, {}, 'present-run', 'gm:intro')).awaiting_player, NO_PLAYER_YET);
  await assertOpeningRunWaits(env, 'present-run', 'gm:intro');
});

test('a GM run that attaches Campaign 0 is told to present the opening, never to roll for it', async () => {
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

test('the player\'s choice is played when the run that presented Campaign 0 stopped before or after it reached Engine', async () => {
  const thread = 'gm:intro';
  const { env: unattached } = await openPainting();
  const { env: restarted } = await campaignZeroEnv();
  await start(restarted, {}, 'stopped-run', thread);
  for (const env of [unattached, restarted]) {
    await resume(env, 'choice-run', thread);
    const check = await tool(env, 'roll_check', { ...CHECK, action: OPENING.choices[0] }, 'choice-run', thread);
    assert.equal(check.status, 'resolved');
    await commit(env, check.operation_id, { gold: 5 }, 'choice-run', thread);
    assert.equal(((await state(env)).save as any).turn_log.at(-1).player_action.choice, 1);
  }
});

test('a run that attaches Campaign 0 while a check is unfinished still recovers and commits that turn', async () => {
  const { env } = await openPainting();
  const { operation_id } = await tool(env, 'roll_check', CHECK);
  await resume(env, 'attach-run', 'gm:intro');
  assert.equal((await tool(env, 'roll_check', CHECK, 'attach-run', 'gm:intro')).status, 'recovered');
  await commit(env, operation_id, { gold: 5 }, 'attach-run', 'gm:intro');
  assert.equal((await state(env)).save!.turn_log.length, 2);
});

test('a run that attaches an ordinary adventure plays the action it brought', async () => {
  const env = createEnv();
  await openAdventure(env);
  await assert.rejects(tool(env, 'roll_check', { ...CHECK, operation_id: 'opening' }), NO_PLAYER_YET, 'but the opening itself is no turn');
  await resume(env, 'player-run', 'gm:late');
  assert.equal((await tool(env, 'roll_check', CHECK, 'player-run', 'gm:late')).status, 'resolved');
});

test('every Campaign 0 player turn must commit an Anify feature', async () => {
  const { env } = await openPainting();
  const { operation_id } = await tool(env, 'roll_check', CHECK);
  const before = await state(env);
  assert.equal((await paint(env, 'pending')).status, 200);
  for (const extra of [{}, { flags: ['decree-found'] }, { relationChanges: [{ characterId: 'lynn_tale', favorability: 5 }] }]) {
    const { code, next_step } = await refuseCommit(env, operation_id, extra);
    assert.deepEqual([code, next_step.tool, next_step.arguments], ['GM_FEATURE_REQUIRED', 'anify_apply_gm_resolution', { operation_id, resolution: scene() }]);
  }
  const decree = { itemId: 'original-oracle-decree-copy', quantity: 1, name: 'Original Oracle Decree Copy' };
  for (const icon of ['https://pictures.test/decree.png', '//pictures.test/r2/decree.png', 'decree.png', '/decree.png', '/r2/', '/r2/web/a decree.png', '/r2/web/../decree.png']) {
    assert.match((await refuseCommit(env, operation_id, { items: [{ ...decree, icon }] })).message, /icon must be a \/r2\/ path or a single emoji/, icon);
  }
  assert.deepEqual(await state(env), before);
  const seal = '/r2/web/v1/worlds/印章.png';
  await commit(env, operation_id, { items: [{ ...decree, icon: '📜' }, { ...decree, itemId: 'sealed-copy', icon: seal }] });
  const save = (await state(env)).save as any;
  assert.deepEqual(save.game.inventory.slice(-2).map(({ icon }: { icon: string }) => icon), ['📜', seal]);
  const quest = { id: 'oracle-doubt', name: 'Doubt in the Oracle', description: 'Trace the decree.', completionConditions: [{ type: 'flag_set', target: 'doubt-traced' }] };
  for (const feature of [{ gold: 120 }, { questOffers: [quest] }]) {
    assert.equal((await commit(env, (await tool(env, 'roll_check', CHECK)).operation_id, feature)).committed, true);
  }
});

test('Campaign 0 delivers its ten steps in order with its prepared media, and corrects a stray turn on the same check', async () => {
  const { env, record } = await openPainting({ wolfHealth: 1 });
  const { sessionId } = record.game.adventure;
  const gold = { gold: 5 };
  const battle = { choices: [], battle: { enemyId: WOLF } };
  const finale = { choices: [], adventureEnd: { reason: 'completed', destinationAreaId: 'aurora-crystal-healer' } };
  const media = (kind: 'image' | 'video', extra: object = {}) =>
    tool(env, `anify_generate_adventure_${kind}`, { adventure_session_id: sessionId, summary: 'The sealed door.', prompt: 'Chains over a white door.', ...extra });
  const fixedAsset = async (kind: 'image' | 'video') => (await env.ADVENTURE_MEDIA!.getByName(UID).get((await media(kind)).task_id))!.fixed_asset;
  const unlocked = async () => (await player(env, 'GET', 'save')).body.record.game.mediaUnlocked;
  /** Roll for a step and have every turn that belongs to another step refused. */
  const check = async (step: number, strays: object[], action = 'Attack whatever comes next') => {
    const checked = await tool(env, 'roll_check', { ...CHECK, action });
    assert.equal(checked.campaignZeroStep.step, step);
    const before = await state(env);
    for (const stray of strays) {
      const { code, message } = await refuseCommit(env, checked.operation_id, stray);
      assert.equal(code, 'GM_FEATURE_REQUIRED');
      for (const part of [`step ${step} of 10`, checked.campaignZeroStep.story, checked.campaignZeroStep.commit]) assert.ok(message.includes(part), part);
    }
    assert.deepEqual(await state(env), before);
    return checked.operation_id as string;
  };

  for (const step of [1, 2, 3]) await commit(env, await check(step, [{}], 'Press on'), gold);
  assert.deepEqual(await unlocked(), { image: false, video: false });
  await assert.rejects(media('video'), /unlocks the video memory/);
  await assert.rejects(media('image'), /unlocks the album memory/);
  // Combat wording never forces a battle into a door step, nor a second one into the finale.
  for (const [step, showcase] of [[4, 'illustration'], [5, 'illustration'], [6, 'illustration'], [7, 'video'], [8, 'image']] as const) {
    const other = showcase === 'video' ? 'image' : 'video';
    const operation_id = await check(step, [{}, gold, { showcase: other }, battle, finale, { ...finale, showcase }]);
    if (showcase === 'illustration') {
      await assert.rejects(commit(env, operation_id, { showcase }), /needs its illustration first/);
      const { status, url } = await media('image', { operation_id });
      assert.deepEqual([status, new URL(url).pathname], ['completed', `/r2/intro/immersive-${step - 3}.png`]);
    } else {
      await assert.rejects(media('image', { operation_id }), /only its three door scenes/);
    }
    await commit(env, operation_id, { showcase });
    if (step === 7) {
      assert.deepEqual(await unlocked(), { image: false, video: true });
      assert.equal(await fixedAsset('video'), 'intro/gen-1.mp4');
      await assert.rejects(media('image'), /unlocks the album memory/);
    }
  }
  assert.deepEqual(await unlocked(), { image: true, video: true });
  assert.equal(await fixedAsset('image'), 'intro/gen-1.png');

  await commit(env, await check(9, [{}, gold, finale]), battle);
  const battling = await state(env);
  for (const key of ['painting', 'battle']) {
    const { body } = await paint(env, key);
    assert.deepEqual([body.prologue, body.record.game.resumeCheckpoint.stateNode], ['resume', 'battle.await_action']);
  }
  assert.deepEqual(await state(env), battling);
  for (let strike = 1; (await state(env)).save!.game.battleState; strike += 1) {
    assert.ok(strike <= 20, 'A beast with one health must fall.');
    await tool(env, 'anify_game_action', { operation_id: `strike-${strike}`, command: `battle.attack ${WOLF}` });
  }
  await commit(env, await check(10, [{}, gold, battle]), finale);
  const save = (await state(env)).save as any;
  assert.deepEqual([save.game.adventure, save.game.currentAreaId], [null, 'aurora-crystal-healer']);
});

test('Campaign 0 restarts from its origin town with its opening, and its painting stays shut once completed', async () => {
  const { env } = await openPainting();
  const { game } = (await tool(env, 'anify_game_action', { operation_id: 'home', command: 'adventure.return' })).save;
  assert.deepEqual([game.currentAreaId, game.adventure], ['chaos-space', null]);
  const started = await start(env, { operation_id: 'restart' }, undefined, 'gm:restart');
  assert.equal(started.save.turn_log[0].narration, OPENING.narrative, 'the GM presents the opening it did not write');
  const save = (await state(env)).save as any;
  assert.deepEqual([save.game.adventure.campaignZero, save.game.adventure.gmThreadId, save.game.adventure.phase], [true, 'gm:restart', 'active']);
  assert.deepEqual([save.turn_log.length, save.turn_log.at(-1).narration], [2, OPENING.narrative]);

  await commit(env, (await tool(env, 'roll_check', CHECK)).operation_id, { choices: [], adventureEnd: { reason: 'completed', destinationAreaId: 'aurora-crystal-healer' } });
  const finished = await state(env);
  const { body } = await paint(env);
  assert.deepEqual([body.prologue, body.record.game.adventure], ['completed', null]);
  assert.equal((await paint(env, 'new-click')).status, 409);
  assert.deepEqual(await state(env), finished);
});
