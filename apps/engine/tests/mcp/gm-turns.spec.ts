import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';

import {
  allowAdmin, anthromyth, CHECK, commit, createEnv, createSave, openAdventure, PASSAGE, player, refusal, refuseCommit, replaceSave, resume,
  scene, start, state, tool, UID, WOLF,
} from '../helpers/engine-env.ts';
import { calculatePlayerCharacterStats } from '../../src/character-stats.ts';

test('a Shell run binds the adventure it starts or resumes to its GM thread, and no other thread takes it over', async () => {
  const env = createEnv();
  await createSave(env);
  await assert.rejects(start(env, { gm_thread_id: 'gm:invented' }, 'start', 'gm:actual'), /does not match/);
  await assert.rejects(start(env, {}, 'start', 'character:wrong'), /Invalid Shell GM thread/);
  const started = await start(env, {}, 'start', 'gm:actual');
  assert.equal(started.save.game.adventure.gmThreadId, 'gm:actual');
  assert.deepEqual([started.context.world_id, started.context.language, started.context.active_area.type], ['anthromyth', 'zh', 'adventure']);
  assert.deepEqual(await start(env, {}, 'start', 'gm:actual'), started);
  await assert.rejects(start(env, {}, 'start', 'gm:another'), /different arguments/);

  const unbound = createEnv();
  const { adventure } = (await openAdventure(unbound)).game;
  assert.equal(adventure!.gmThreadId, null);
  const bound = { ...adventure, gmThreadId: 'gm:history' };
  assert.deepEqual((await resume(unbound, 'resume', 'gm:history')).save.game.adventure, bound);
  assert.deepEqual((await state(unbound)).save!.game.adventure, bound);
  await assert.rejects(resume(unbound, 'wrong-resume', 'gm:replacement'), /does not match/);
  assert.deepEqual((await resume(unbound)).save.game.adventure, bound, 'a native client resumes without a thread');
  await assert.rejects(tool(unbound, 'roll_check', CHECK, 'wrong-turn', 'gm:other'), /does not match/);
  assert.equal((await tool(unbound, 'roll_check', CHECK, 'turn', 'gm:history')).status, 'resolved');
});

test('setup rejections provide the selected canonical area and preserve the save for corrected retry', async () => {
  const env = createEnv();
  await createSave(env);
  await tool(env, 'anify_game_action', { operation_id: 'select-area', command: `explore.enter ${PASSAGE}` });
  const before = await state(env);
  const operation_id = 'setup';
  for (const args of [{ session_intent: 'resume' }, { session_intent: 'new' }, { session_intent: 'new', area_id: 'display name instead of id' }]) {
    const { code, next_step } = await refusal(env, 'anify_start_adventure', { operation_id, ...args });
    assert.equal(code, 'GM_ADVENTURE_REQUIRED');
    assert.deepEqual([next_step.tool, next_step.arguments], ['anify_start_adventure', { operation_id, session_intent: 'new', area_id: PASSAGE }]);
    assert.deepEqual(await state(env), before);
  }
  const { save } = await start(env);
  assert.deepEqual([save.game.adventure.phase, save.game.adventure.returnTownAreaId, save.game.pendingAdventureOriginAreaId], ['opening', 'town-market-bakery', null]);
});

test('an opening only opens: it takes an object, brings no effects, and commits once', async () => {
  const env = createEnv();
  await createSave(env);
  await start(env);
  const before = await state(env);
  const text = await refusal(env, 'anify_apply_gm_resolution', { operation_id: 'opening', resolution: JSON.stringify(scene()) });
  assert.match(text.message, /resolution must be a JSON object/);
  for (const effects of [
    { choices: [], adventureEnd: { reason: 'completed', destinationAreaId: 'aurora-crystal-healer' } },
    { choices: [], battle: { enemyId: WOLF } },
    { gold: 100 },
  ]) {
    const { code, next_step } = await refuseCommit(env, 'opening', effects);
    assert.deepEqual([code, next_step.tool], ['GM_OPENING_REQUIRED', 'anify_apply_gm_resolution']);
  }
  assert.deepEqual(await state(env), before);
  await tool(env, 'anify_apply_gm_resolution', { operation_id: 'opening', resolution: scene() });
  const save = (await state(env)).save as any;
  assert.deepEqual([save.game.adventure.phase, save.game.adventure.turnCount], ['active', 1]);
  assert.deepEqual(save.turn_log.map(({ turn }: any) => turn), [1]);
  assert.equal((await tool(env, 'anify_pending_turn_get')).pending, false);
});

test('roll_check keeps its bounds and rolls twice for advantage', async () => {
  const env = createEnv();
  await openAdventure(env);
  await assert.rejects(tool(env, 'roll_check', { ...CHECK, dc: 41 }), /dc must be between 1 and 40/);
  const roll = await tool(env, 'roll_check', { ...CHECK, advantage: 'advantage', dc: 15, modifier: 2 });
  assert.deepEqual([roll.dc, roll.modifier, roll.advantage, roll.rolls.length], [15, 2, 'advantage', 2]);
  assert.equal(roll.kept_roll, Math.max(...roll.rolls));
  assert.ok(['critical_success', 'success', 'failure', 'critical_failure'].includes(roll.outcome));
});

test('what the GM is sent adds up to the stored save, from the opening through a battle to the end', async () => {
  const world = anthromyth();
  world.enemies!.find(({ id }) => id === WOLF)!.health = 1;
  const env = createEnv({ world });
  await createSave(env);
  let known = withoutNulls((await tool(env, 'anify_save_get')).save.game);
  const read = async (result: any, narrative?: string) => {
    known = result.save_note ? merge(known, result.save.game) : withoutNulls(result.save.game);
    // The only field left out is the narration, because the GM has just written it.
    if (narrative) known.narrative.adventureProgress[PASSAGE].lastNarrative = narrative;
    assert.deepEqual(known, withoutNulls(asSent((await state(env)).save!).game));
    return result;
  };
  const { narrative } = scene();
  await read(await start(env));
  await player(env, 'POST', 'action', { command: 'inventory.drop return-scroll 1', active: null });
  const opened = await read(await commit(env, 'opening'), narrative);
  assert.equal(opened.save_note, undefined, 'the player changed the save meanwhile, so the GM gets all of it');
  const turn = async (extra: object) => read(await commit(env, (await tool(env, 'roll_check', CHECK)).operation_id, extra), narrative);
  const item = await turn({ items: [{ itemId: 'healing-potion', quantity: 2 }], relationChanges: [{ characterId: 'lynn_tale', favorability: 5, event: 'Shared a map.' }] });
  assert.deepEqual([item.save_note !== undefined, 'turn_log' in item.save, 'profile' in item.save, 'visitedAreas' in item.save.game], [true, false, false, false]);
  await turn({ choices: [], battle: { enemyId: WOLF } });
  for (let strike = 1; (await state(env)).save!.game.battleState; strike += 1) {
    assert.ok(strike <= 20, 'A beast with one health must fall.');
    await read(await tool(env, 'anify_game_action', { operation_id: `strike-${strike}`, command: `battle.attack ${WOLF}` }));
  }
  await turn({ choices: [], adventureEnd: { reason: 'completed', destinationAreaId: 'aurora-crystal-healer' } });
  assert.equal(known.adventure, undefined);
});

/** The GM also gets the stats that Engine calculates, because the maximum health in the save leaves out the equipment. */
const asSent = <T extends { game: Parameters<typeof calculatePlayerCharacterStats>[0] }>(save: T) => ({ ...save, game: { ...save.game, characterStats: calculatePlayerCharacterStats(save.game) } });

/** The save without the fields that are null, which say the same as absent ones. */
function withoutNulls(value: any): any {
  if (Array.isArray(value) || value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== null).map(([key, entry]) => [key, withoutNulls(entry)]));
}

function merge(known: any, changes: any): any {
  const isObject = (value: unknown) => value !== null && typeof value === 'object' && !Array.isArray(value);
  const merged = { ...known };
  for (const [key, change] of Object.entries(changes)) merged[key] = isObject(change) && isObject(known[key]) ? merge(known[key], change) : change;
  return withoutNulls(merged);
}

test('a complete turn commits its check, story, items and flags to the save, and refuses what the GM may not decide', async () => {
  const env = createEnv();
  const opened = await openAdventure(env);
  const check = await tool(env, 'roll_check', { ...CHECK, action: 'Inspect', modifier: 3 });
  assert.equal(check.actionKind, 'investigate');
  assert.ok(check.ruleAdvice);
  const { turn } = await tool(env, 'anify_pending_turn_get');
  assert.deepEqual([turn.kind, turn.action_kind], ['resolution', 'investigate']);
  for (const shown of [check, turn]) assert.equal('resolution' in shown, false, 'the rule result stays inside Engine');
  const before = await state(env);
  for (const [extra, message] of [
    [{ revision: 999, ruleDelta: { player: { gold: 999_999 } } }, /Engine-owned fields: revision, ruleDelta/],
    [{ flags: { 'track-source-identified': true } }, /resolution\.flags must be an array of non-empty strings/],
    [{ items: [{ name: 'Invented Potion', quantity: 1 }] }, /resolution\.items\[0\]\.itemId is required/],
    [{ items: [{ itemId: 'old lamp', quantity: 1, name: 'Old Lamp' }] }, /resolution\.items\[0\]\.itemId must not contain spaces.*"old-lamp"/],
    [{ items: [{ itemId: '旧　灯', quantity: 1, name: '旧灯' }] }, /itemId must not contain spaces/],
    [{ items: [{ itemId: 'invented-potion', quantity: 1 }] }, /Catalog item "invented-potion" was not found/],
  ] as const) assert.match((await refuseCommit(env, check.operation_id, extra)).message, message);
  assert.deepEqual(await state(env), before);

  const torch = { itemId: 'field-torch', quantity: 1, name: 'Field Torch', description: 'A torch found beside the trail.', icon: '🔥' };
  await commit(env, check.operation_id, { flags: ['track-source-identified'], items: [torch] });
  const { save, pending } = await state(env);
  const entry = save!.turn_log[1] as any;
  assert.deepEqual([save!.turn_log.length, entry.turn, entry.check.action, pending], [2, 2, 'Inspect', null]);
  assert.deepEqual([entry.player_action.text, entry.player_action.custom, entry.player_action.choice], ['Inspect', false, 2]);
  assert.equal(save!.game.resumeCheckpoint.revision, opened.game.resumeCheckpoint.revision + 1);
  assert.deepEqual(save!.game.inventory.find(({ itemId }) => itemId === 'field-torch'), { ...torch, kind: 'other' });
  const found = ['success', 'critical_success'].includes(check.outcome);
  assert.equal(save!.game.flags[found ? 'clue-found' : 'investigation-cost'], true, 'Engine applies the rule result itself');
  assert.equal(save!.game.flags['track-source-identified'], true);
  assert.equal(save!.game.storyProgress.campaigns.prologue!.completed, true, 'the flag completes the last task of its campaign');
});

test('a quest offer needs known goals and rewards, is accepted from the browser and pays once completed', async () => {
  const env = createEnv();
  await openAdventure(env);
  const traced = [{ type: 'flag_set', target: 'diversion-traced' }];
  const quest = { id: 'crystal-diversion', name: 'Crystal Diversion', description: 'Trace it.', completionConditions: traced };
  const { operation_id } = await tool(env, 'roll_check', CHECK);
  for (const [change, message] of [
    [{ rewards: { exp: 25 } }, /resolution\.questOffers\[0\]\.rewards must be an array/],
    [{ completionConditions: undefined }, /completionConditions must list at least one condition/],
    [{ id: 'crystal diversion' }, /id must be lowercase-hyphenated/],
    [{ rewards: [{ type: 'item', id: 'invented-amulet', amount: 1 }] }, /reward item "invented-amulet" is not in the world item catalog/],
    [{ completionConditions: [{ type: 'enemy_defeated', target: 'invented-beast' }] }, /unknown enemy "invented-beast"/],
    // Accepted, these would take gold away, stop every later turn, or pay at once.
    [{ rewards: [{ type: 'gold', amount: -100 }] }, /amount must be a positive integer/],
    [{ rewards: [{ type: 'exp', amount: -1 }] }, /amount must be a positive integer/],
    [{ completionConditions: [{ type: 'enemy_defeated', target: WOLF, count: 0 }] }, /count must be a positive integer/],
  ] as const) assert.match((await refuseCommit(env, operation_id, { questOffers: [{ ...quest, ...change }] })).message, message);
  assert.deepEqual((await state(env)).save!.game.pendingQuestOffers, []);

  await commit(env, operation_id, { questOffers: [{ ...quest, category: 'side', objectives: [{ id: 'trace', description: 'Trace the handoff mark.' }],
    rewards: [{ type: 'exp', amount: 25 }] }] });
  assert.equal((await player(env, 'POST', 'action', { command: 'quest.offer-accept crystal-diversion', active: null })).body.success, true);
  const accepted = (await state(env)).save!.game;
  assert.deepEqual([accepted.pendingQuestOffers, accepted.dynamicQuests.activeQuestIds], [[], ['crystal-diversion']]);

  const next = await tool(env, 'roll_check', CHECK);
  assert.match((await refuseCommit(env, next.operation_id, { questOffers: [quest] })).message, /"crystal-diversion" is already offered, active, completed/);
  const { game } = (await commit(env, next.operation_id, { flags: ['diversion-traced'] })).save;
  assert.deepEqual([game.dynamicQuests.activeQuestIds, game.dynamicQuests.completedQuestIds], [[], ['crystal-diversion']]);
  assert.equal(game.player.exp, accepted.player.exp + 25);
});

test('continuous native turns use one check and one commit each, and repeats return the first result', async () => {
  const env = createEnv();
  let save = await openAdventure(env);
  for (const action of ['Inspect a marker', 'Inspect another marker']) {
    const args = { ...CHECK, action, adventure_session_id: save.game.adventure!.sessionId, revision: save.game.resumeCheckpoint.revision };
    const check = await tool(env, 'roll_check', args);
    assert.equal(check.status, 'resolved');
    const prepared = await state(env);
    assert.deepEqual([prepared.save, prepared.pending?.check_result.check_id], [save, check.check_id]);
    const { check_id, rolls } = await tool(env, 'roll_check', { ...args, operation_id: check.operation_id });
    assert.deepEqual([check_id, rolls], [check.check_id, check.rolls]);
    const committed = await commit(env, check.operation_id);
    assert.deepEqual(committed.next_turn, { adventure_session_id: args.adventure_session_id, revision: args.revision + 1 });
    assert.deepEqual(await commit(env, check.operation_id), committed);
    save = (await state(env)).save!;
  }
  const { pending, save: stored } = await state(env);
  assert.deepEqual([pending, stored!.turn_log.length], [null, 3]);
});

test('a check needs the current session and revision and takes no rule fields from the model', async () => {
  const env = createEnv();
  const save = await openAdventure(env);
  const before = await state(env);
  for (const invalid of [{ revision: undefined }, { adventure_session_id: undefined }, { ruleDelta: { gold: 999 } }]) {
    await refusal(env, 'roll_check', { ...CHECK, ...invalid });
  }
  const current = { ...CHECK, adventure_session_id: save.game.adventure!.sessionId, revision: save.game.resumeCheckpoint.revision };
  for (const stale of [{ revision: current.revision - 1 }, { adventure_session_id: 'previous-session' }]) {
    const answer = await tool(env, 'roll_check', { ...current, ...stale }, 'shell-turn');
    assert.deepEqual([answer.status, answer.operation_id, answer.rolls, answer.save], ['state_changed', 'shell-turn', undefined, asSent(save)]);
    assert.deepEqual([answer.next_step.tool, answer.next_step.arguments], ['roll_check', { ...current, operation_id: 'shell-turn' }]);
  }
  assert.deepEqual(await state(env), before);
  assert.equal(await env.USER_STATE.getByName(UID).getReceiptJson('shell-turn', 'roll-check'), null);
  assert.equal((await tool(env, 'roll_check', current, 'shell-turn')).status, 'resolved');
});

test('a check without a known action_kind rolls nothing and names the ones to choose from, and a retry keeps its kind', async () => {
  const env = createEnv();
  const { game } = await openAdventure(env);
  const before = await state(env);
  for (const action_kind of [undefined, '战斗', 'Combat', 1]) {
    assert.match((await refusal(env, 'roll_check', { ...CHECK, action_kind }, 'turn')).message,
      /action_kind is required and must be one of combat, investigate, social, recover, movement, general/);
  }
  assert.deepEqual(await state(env), before);
  const args = { ...CHECK, action: '休息', action_kind: 'recover', adventure_session_id: game.adventure!.sessionId, revision: game.resumeCheckpoint.revision };
  const check = await tool(env, 'roll_check', args, 'turn');
  assert.equal(check.actionKind, 'recover');
  assert.match((await refusal(env, 'roll_check', { ...args, action_kind: 'combat' }, 'turn')).message, /different arguments/);
  assert.equal((await tool(env, 'anify_pending_turn_get')).turn.action_kind, 'recover');
});

test('two checks at the same time persist one roll', async () => {
  const env = createEnv();
  await openAdventure(env);
  const [a, b] = await Promise.all([tool(env, 'roll_check', CHECK), tool(env, 'roll_check', CHECK)]);
  assert.deepEqual([a.status, b.status].sort(), ['recovered', 'resolved']);
  assert.deepEqual([a.check_id, a.operation_id], [b.check_id, b.operation_id]);
});

test('an unfinished turn is recovered by the next native or Shell run and commits once', async () => {
  for (const [original, recovery] of [[undefined, undefined], ['original-shell', 'recovery-shell']]) {
    const env = createEnv();
    await openAdventure(env);
    const first = await tool(env, 'roll_check', CHECK, original);
    const later = { ...CHECK, action: 'A later player request', adventure_session_id: first.adventure_session_id, revision: first.revision };
    const recovered = await tool(env, 'roll_check', later, recovery);
    assert.deepEqual([recovered.status, recovered.operation_id, recovered.check_id, recovered.action], ['recovered', first.operation_id, first.check_id, CHECK.action]);
    assert.ok(recovered.save);
    const committed = await commit(env, recovered.operation_id, {}, recovery);
    assert.deepEqual(await commit(env, recovered.operation_id, {}, recovery), committed);
    if (recovery) assert.deepEqual(await tool(env, 'roll_check', later, recovery), recovered);
    assert.equal((await state(env)).save!.turn_log.length, 2);
  }
});

test('a later Shell run finishes a pending fight only under its original operation, and only with a battle', async () => {
  const env = createEnv();
  await openAdventure(env);
  const check = await tool(env, 'roll_check', { ...CHECK, action: '腐化的狼冲进外门', action_kind: 'combat' }, 'original');
  assert.equal(check.actionKind, 'combat');
  const battle = { choices: [], battle: { enemyId: WOLF } };
  const before = await state(env);
  const { code, pending_kind, next_step } = await refuseCommit(env, 'recovery', battle, 'recovery');
  assert.deepEqual([code, pending_kind, next_step.tool, next_step.arguments], ['GM_OPERATION_MISMATCH', 'resolution', 'anify_pending_turn_get', {}]);
  assert.equal((await tool(env, next_step.tool, next_step.arguments)).turn.operation_id, 'original');
  for (const run of ['recovery', 'recovery', 'finalizer']) assert.equal((await tool(env, 'anify_begin_operation', {}, run)).operation_id, 'original');
  assert.match((await refuseCommit(env, 'unrelated-old-run', {}, 'recovery')).message, /does not match the trusted Shell operation/);
  assert.match((await refuseCommit(env, 'original', {}, 'finalizer')).message, /Combat resolutions must start an Engine battle/);
  const now = await state(env);
  assert.deepEqual([now.save, now.pending], [before.save, before.pending]);

  const committed = await commit(env, 'original', battle, 'finalizer');
  const { game, turn_log } = (await state(env)).save as any;
  assert.deepEqual([game.resumeCheckpoint.stateNode, game.battleState.enemies[0].id], ['battle.await_action', WOLF]);
  assert.deepEqual(turn_log.at(-1).options, []);
  assert.equal((await tool(env, 'anify_begin_operation', {}, 'finalizer')).operation_id, 'original');
  assert.deepEqual(await commit(env, 'original', battle, 'finalizer'), committed);
});

test('in a world without enemies the story ends a fight, also for a player whose fight was refused before', async () => {
  const env = createEnv({ world: { ...anthromyth(), enemies: [] } });
  await openAdventure(env);
  assert.equal((await tool(env, 'roll_check', { ...CHECK, action: 'Attack the beast', action_kind: 'combat' }, 'original')).actionKind, 'combat');
  assert.match((await refuseCommit(env, 'original', { choices: [], battle: { enemyId: WOLF } }, 'original')).message, /not found/);
  assert.equal((await tool(env, 'roll_check', CHECK, 'later')).status, 'recovered');
  await commit(env, 'original', {}, 'later');
  const save = (await state(env)).save as any;
  assert.deepEqual([save.game.battleState, save.game.adventure.choices], [null, ['Follow', 'Inspect', 'Wait']]);
  assert.equal((await state(env)).pending, null);
  assert.equal((await tool(env, 'roll_check', CHECK, 'next')).status, 'resolved');
});

test('a commit without its check is refused with the arguments of the missing check and plays on after it', async () => {
  for (const [operation_id, run, code] of [['native-turn', undefined, 'GM_CHECK_REQUIRED'], ['previous-turn', 'shell-turn', 'GM_OPERATION_MISMATCH']] as const) {
    const env = createEnv();
    const { game } = await openAdventure(env);
    const before = await state(env);
    const offer = { questOffers: [{ id: 'inspect-tools', name: 'Inspect tools', description: 'Inspect them.', completionConditions: [{ type: 'flag_set', target: 'tools-inspected' }] }] };
    const error = await refuseCommit(env, operation_id, offer, run);
    assert.equal(error.code, code);
    assert.equal(error.next_step.tool, 'roll_check');
    assert.deepEqual(error.next_step.arguments, { operation_id: run ?? operation_id, adventure_session_id: game.adventure!.sessionId, revision: game.resumeCheckpoint.revision });
    assert.deepEqual(await refuseCommit(env, operation_id, offer, run), error);
    assert.deepEqual(await state(env), before);
    const check = await tool(env, 'roll_check', { ...CHECK, ...error.next_step.arguments }, run);
    assert.equal((await commit(env, check.operation_id, offer, run)).save.game.pendingQuestOffers.length, 1);
  }
});

test('no check is rolled during a battle, because the turn it opens could never be committed', async () => {
  const env = createEnv();
  await openAdventure(env);
  const { operation_id } = await tool(env, 'roll_check', { ...CHECK, action: 'Attack the wolf', action_kind: 'combat' });
  await commit(env, operation_id, { choices: [], battle: { enemyId: WOLF } });
  const before = await state(env);
  assert.match((await refusal(env, 'roll_check', CHECK)).message, /battle actions during an active battle/);
  assert.deepEqual(await state(env), before);
});

test('the die decides what a fight or a rest gives or takes in any language, and a natural 20 or 1 outweighs every modifier', async (t) => {
  const battle = { choices: [], battle: { enemyId: WOLF } };
  for (const [die, action, action_kind, dc, modifier, outcome, gained] of [
    [20, 'Attack the wolf', 'combat', 40, 0, 'critical_success', { exp: 25, gold: 20, hp: 0, mp: 0 }],
    [11, '攻击狼', 'combat', 10, 0, 'success', { exp: 10, gold: 8, hp: 0, mp: 0 }],
    [11, '攻击狼', 'combat', 12, 0, 'failure', { exp: 0, gold: 0, hp: -10, mp: 0 }],
    [1, 'Attack the wolf', 'combat', 1, 20, 'critical_failure', { exp: 0, gold: 0, hp: -10, mp: 0 }],
    [20, '在火边休息', 'recover', 10, 0, 'critical_success', { exp: 0, gold: 0, hp: 30, mp: 10 }],
    [11, 'Rest by the fire', 'recover', 12, 0, 'failure', { exp: 0, gold: 0, hp: 15, mp: 0 }],
    // The kind decides, not the words.
    [11, 'Attack the wolf', 'social', 12, 0, 'failure', { exp: 0, gold: 0, hp: 0, mp: 0 }],
  ] as const) {
    const env = createEnv();
    const record = await openAdventure(env);
    Object.assign(record.game.player, { hp: 40, mp: 5 });
    allowAdmin(env);
    assert.equal((await replaceSave(env, record)).status, 200);
    const random = t.mock.method(Math, 'random', () => (die - 1) / 20);
    const check = await tool(env, 'roll_check', { ...CHECK, action, action_kind, dc, modifier });
    random.mock.restore();
    assert.deepEqual([check.kept_roll, check.outcome], [die, outcome]);
    await commit(env, check.operation_id, action_kind === 'combat' ? battle : {});
    const { player: now } = (await state(env)).save!.game;
    const { player: was } = record.game;
    assert.deepEqual({ exp: now.exp - was.exp, gold: now.gold - was.gold, hp: now.hp - was.hp, mp: now.mp - was.mp }, gained, `${action}: ${outcome}`);
  }
});

/** Gives the player a potion, a sword and two potions that did not fit; then a check waits for its commit. */
async function rollBeforeCommand(t: TestContext, die = 20) {
  const env = createEnv();
  const record = await openAdventure(env);
  Object.assign(record.game, {
    inventory: [{ itemId: 'return-scroll', quantity: 100 }, { itemId: 'healing-potion', quantity: 1 }, { itemId: 'iron-sword', name: 'Iron Sword', quantity: 1, kind: 'equipment', slot: 'weapon' }],
    pendingInventory: [{ itemId: 'healing-potion', name: 'Healing Potion', quantity: 2, kind: 'consumable' }],
  });
  allowAdmin(env);
  assert.equal((await replaceSave(env, record)).status, 200);
  const random = t.mock.method(Math, 'random', () => (die - 1) / 20);
  const check = await tool(env, 'roll_check', { ...CHECK, action: 'Attack the wolf', action_kind: 'combat', dc: 12 });
  random.mock.restore();
  const command = async (text: string) => {
    const { status, body } = await player(env, 'POST', 'action', { command: text, active: null });
    assert.deepEqual([status, body.success], [200, true], `${text}: ${body.message}`);
  };
  return { env, check, command, was: record.game.player };
}
const amount = (save: { game: { inventory: { itemId: string; quantity: number }[] } }, id: string) => save.game.inventory.find(({ itemId }) => itemId === id)?.quantity ?? 0;

test('a checked turn commits once to the save as the player has changed it since the roll', async (t) => {
  const potion = 'healing-potion';
  for (const [change, die, holds] of [
    ['inventory.drop healing-potion 1', 20, (save) => amount(save, potion) === 0],
    ['inventory.drop healing-potion 1', 2, (save) => amount(save, potion) === 0],
    ['character.equip iron-sword', 20, (save) => save.game.equippedItems.includes('iron-sword')],
    ['inventory.claim', 20, (save) => amount(save, potion) === 3 && !save.game.pendingInventory?.length],
    ['companion chat', 20, () => true],
  ] as [string, number, (save: any) => boolean][]) {
    const { env, check, command, was } = await rollBeforeCommand(t, die);
    if (change === 'companion chat') await tool(env, 'anify_memory_remember', { operation_id: 'chat', character: 'Lynn', memory: 'Mira likes tea.' });
    else await command(change);
    const changed = (await state(env)).save!;
    assert.ok(holds(changed), change);

    const recovered = await tool(env, 'roll_check', CHECK);
    assert.deepEqual([recovered.status, recovered.check_id], ['recovered', check.check_id]);
    const battle = { choices: [], battle: { enemyId: WOLF } };
    const committed = await commit(env, check.operation_id, battle);
    assert.deepEqual(await commit(env, check.operation_id, battle), committed, 'a repeat returns the first result');
    const { save, pending } = await state(env);
    assert.deepEqual([pending, save!.turn_log.length], [null, 2]);
    if (change === 'companion chat') assert.ok(committed.save_note);
    else assert.deepEqual(committed.save, asSent(save!), 'the GM has not read what the player changed, so it gets the whole save');
    assert.ok(holds(save), `${change} is kept`);
    assert.deepEqual([save!.game.inventory, save!.game.equippedItems], [changed.game.inventory, changed.game.equippedItems]);
    const now = save!.game.player;
    assert.deepEqual([now.exp - was.exp, now.gold - was.gold, now.hp - was.hp], die === 20 ? [25, 20, 0] : [0, 0, -10], change);
  }
});

test('a checked turn ends with its adventure, so the player can go on to a companion at once', async (t) => {
  const { env, check, command } = await rollBeforeCommand(t);
  await command('adventure.return');
  assert.equal((await player(env, 'GET', 'save')).body.pending, false);
  assert.deepEqual(await tool(env, 'anify_pending_turn_get'), { pending: false, turn: null });
  await refuseCommit(env, check.operation_id);
  const { companion } = (await player(env, 'POST', 'companions', { name: 'Mo', description: 'Quiet.' })).body;
  const slot = { worldId: 'anthromyth', companionId: companion.id };
  const entered = await player(env, 'POST', 'adventure/enter', { ...slot, language: 'en' });
  assert.equal(entered.status, 200, JSON.stringify(entered.body));
  assert.equal((await player(env, 'POST', 'adventure/leave', slot)).status, 200);
  assert.equal(JSON.parse(await env.USER_STATE.getByName(UID).getSnapshotJson()).pending, null, 'the ended turn is also gone from the storage');
});
