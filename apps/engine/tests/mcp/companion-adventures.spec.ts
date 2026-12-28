import assert from 'node:assert/strict';
import test, { after, before, describe } from 'node:test';
import { activeSlot, type Account } from '../helpers/engine-client.ts';
import { assertLocalOnly, startLocalEngine } from '../helpers/local-engine.ts';
import { sampleWorld } from '../../../../packages/module-contract/tests/sample.ts';
import { companionWorld, publishedCharacter, publishedWorld } from '../helpers/companion-worlds.ts';

// Everything here runs the real Worker and Durable Objects in workerd, on temporary storage with outbound requests refused.
describe('companion adventures on isolated storage', { concurrency: false }, () => {
  let engine: Awaited<ReturnType<typeof startLocalEngine>>;
  const reality = {} as Record<Account, any>;
  const API = '/api/v1/player';
  type Slot = { worldId: string; characterId: string };

  before(async () => {
    engine = await startLocalEngine();
    reality.A = await engine.seedReality('A');
    reality.B = await engine.seedReality('B');
  });
  after(async () => {
    assert.deepEqual(engine.refused, [], 'no request may leave the fixture');
    await engine.dispose();
  });

  const call = async (account: Account, method: string, path: string, body?: unknown, key: string = crypto.randomUUID()) => {
    const response = await engine.request(account, method, `${API}${path}`, body, { 'idempotency-key': key });
    return { status: response.status, body: await response.json() as any };
  };
  const ok = async (...args: Parameters<typeof call>) => {
    const result = await call(...args);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    return result.body;
  };
  let companions = 0;
  /** A published character whom nobody has taken along yet, as a save holds it. */
  const companion = async (description = 'A quiet cartographer with a brass eye.') => {
    const id = `friend-${++companions}`;
    await engine.publish(...publishedCharacter(id, { name: { en: 'Mo', zh: '小墨' }, description: { en: description, zh: '安静的制图师。' } }));
    return { id, name: 'Mo', description };
  };
  const enter = (account: Account, slot: Slot, key?: string) => call(account, 'POST', '/adventure/enter', { ...slot, language: 'en' }, key);
  const leave = (account: Account, slot: Slot, key?: string) => call(account, 'POST', '/adventure/leave', slot, key);
  const rejected = async (account: Account, status: number, error: string, run: () => ReturnType<typeof call>) => {
    const unchanged = await engine.save(account);
    assert.deepEqual(await run(), { status, body: { error } });
    assert.deepEqual(await engine.save(account), unchanged);
  };

  test('two worlds and reality keep separate saves through retries, double clicks and restarts', async () => {
    const mo = await companion();
    const one = { worldId: 'world-one', characterId: mo.id };
    const two = { worldId: 'world-two', characterId: mo.id };

    const retries = await Promise.all([enter('A', one, 'enter-one'), enter('A', one, 'enter-one'), enter('A', one, 'enter-one-click-2'), enter('A', one, 'enter-one-click-3')]);
    for (const result of retries) assert.deepEqual(result, { status: 200, body: { active: one } });
    const fresh = await engine.save('A');
    assert.deepEqual(fresh.game.companion, mo);
    assert.equal(fresh.game.worldId, 'world-one');
    assert.equal(fresh.profile.name, 'Player A');
    assert.equal(fresh.game.adventure, null, 'the player still chooses a playable area from the server save');
    assert.deepEqual([fresh.turn_log, fresh.game.narrative.characterRelations], [[], {}]);

    await ok('A', 'POST', '/action', { command: 'inventory.drop potion 3', active: one });
    const progressOne = await engine.save('A');
    assert.equal(progressOne.game.inventory[0].quantity, 2);
    assert.deepEqual(await leave('A', one), { status: 200, body: { active: null } });
    assert.deepEqual(await engine.save('A'), reality.A);

    assert.equal((await enter('A', two)).status, 200);
    const openingTwo = await engine.save('A');
    assert.equal(openingTwo.game.adventure.prologueStep, 0);
    assert.deepEqual(openingTwo.game.adventure.partyCharacterIds, [mo.id], 'the world NPC party never joins');
    await ok('A', 'POST', '/action', { command: 'inventory.drop potion 1', active: two });
    const progressTwo = await engine.save('A');

    await engine.reload();
    assert.deepEqual(await engine.save('A'), progressTwo);
    assert.equal((await leave('A', two)).status, 200);
    assert.equal((await enter('A', one)).status, 200);
    assert.deepEqual(await engine.save('A'), progressOne);
    assert.equal((await leave('A', one)).status, 200);
    assert.equal((await enter('A', two)).status, 200);
    assert.deepEqual(await engine.save('A'), progressTwo);
    assert.equal((await leave('A', two)).status, 200);
    assert.deepEqual(await engine.save('A'), reality.A);
    assert.deepEqual(await engine.save('B'), reality.B);
  });

  test('only a published character comes along, and only into the save of the player who took them', async () => {
    const mo = await companion();
    const slot = { worldId: 'world-one', characterId: mo.id };
    assert.equal((await enter('A', slot)).status, 200);
    const before = await engine.save('A');
    const [draft, tried] = publishedCharacter('draft-friend-1');
    await engine.publish(draft, tried);
    await engine.publish(...publishedCharacter('damaged', { age: 12 }));
    // A world character is no published character, and one that is only tried out is not published.
    for (const characterId of ['nobody', 'lynn_tale', 'draft-friend-1', 'damaged', `companion-${crypto.randomUUID()}`, 'x'.repeat(600)]) {
      await rejected('B', 404, 'character_not_found', () => enter('B', { worldId: 'world-one', characterId }));
    }
    await rejected('B', 400, 'invalid_adventure', () => call('B', 'POST', '/adventure/enter', { worldId: 'world-one', companionId: mo.id, language: 'en' }));
    await rejected('B', 409, 'adventure_mismatch', () => leave('B', slot));
    await rejected('B', 409, 'active_slot_mismatch', () => call('B', 'POST', '/action', { command: 'inventory.drop potion 1', active: slot }));
    assert.deepEqual(await engine.save('A'), before);
    assert.equal((await leave('A', slot)).status, 200);
  });

  test('the card of the companion follows its publication and the language on entry, and a withdrawn character holds nobody', async () => {
    const mo = await companion();
    const slot = { worldId: 'world-one', characterId: mo.id };
    const saved = async () => (await engine.save('A')).game.companion;
    assert.equal((await enter('A', slot)).status, 200);
    await ok('A', 'POST', '/action', { command: 'inventory.drop potion 1', active: slot });
    assert.deepEqual(await saved(), mo);
    assert.equal((await leave('A', slot)).status, 200);
    await ok('A', 'POST', '/adventure/enter', { ...slot, language: 'zh' });
    assert.deepEqual(await saved(), { id: mo.id, name: '小墨', description: '安静的制图师。' });

    // Withdrawn while the player is inside: the game goes on and the player can leave. Coming back takes a published character.
    const [key, value] = publishedCharacter(mo.id);
    await engine.unpublish(key);
    await ok('A', 'POST', '/action', { command: 'inventory.drop potion 1', active: slot });
    assert.equal((await enter('A', slot)).status, 200, 'the player is there already');
    const { thread, started } = await openAdventure('A', slot);
    assert.equal(started.party.companion.name, '小墨');
    const { operation_id } = await check('A', { thread });
    await engine.tool('A', 'anify_apply_gm_resolution', turn(operation_id), { thread });
    const progress = await engine.save('A');
    assert.equal((await leave('A', slot)).status, 200);
    await rejected('A', 404, 'character_not_found', () => enter('A', slot));
    await engine.publish(key, value);
    assert.equal((await enter('A', slot)).status, 200);
    const back = await engine.save('A');
    assert.deepEqual(back.game.companion, { id: mo.id, name: 'Ada Reed', description: 'Steers the last ferry.' });
    assert.deepEqual([back.turn_log, back.game.inventory, back.game.adventure], [progress.turn_log, progress.game.inventory, progress.game.adventure]);
    assert.equal((await leave('A', slot)).status, 200);
  });

  test('a companion who lives in the world is that person and not there twice', async () => {
    const world = companionWorld('home-of-lynn');
    world.characters[0]!.characterId = 'lynn';
    await engine.publish(...publishedWorld(world));
    const [own, other] = ['lynn', 'lyra'].map((characterId) => ({ worldId: 'home-of-lynn', characterId }));
    assert.equal((await enter('A', own)).status, 200);
    const { thread, started } = await openAdventure('A', own);
    assert.equal(started.save.game.companion, undefined, 'the start leaves out what it did not change');
    assert.deepEqual(started.save.game.adventure.partyCharacterIds, ['lynn_tale']);
    assert.deepEqual([started.party.companion.id, started.party.companion.characterId], ['lynn_tale', 'lynn']);
    assert.equal((await engine.save('A')).game.companion.id, 'lynn');
    const first = await check('A', { thread });
    await engine.tool('A', 'anify_apply_gm_resolution', { ...turn(first.operation_id),
      resolution: { ...turn('').resolution, relationChanges: [{ characterId: 'lynn_tale', favorability: 7, summary: 'Old friends.' }] } }, { thread });
    const second = await check('A', { thread });
    assert.equal(second.party.companion.relation.favorability, 7);
    await engine.tool('A', 'anify_apply_gm_resolution', turn(second.operation_id), { thread });
    assert.equal((await leave('A', own)).status, 200);

    assert.equal((await enter('A', other)).status, 200);
    assert.deepEqual((await openAdventure('A', other)).started.save.game.adventure.partyCharacterIds, ['lyra']);
    assert.equal((await leave('A', other)).status, 200);
  });

  test('a second device with a stale view is refused with no side effect', async () => {
    const mo = await companion();
    const one = { worldId: 'world-one', characterId: mo.id };
    const two = { worldId: 'world-two', characterId: mo.id };
    const drop = (slot: Slot | null, key?: string) => call('A', 'POST', '/action', { command: 'inventory.drop potion 1', active: slot }, key);

    assert.equal((await enter('A', one, 'stale-enter')).status, 200);
    for (const stale of [null, two]) await rejected('A', 409, 'active_slot_mismatch', () => drop(stale));
    await rejected('A', 400, 'invalid_active', () => call('A', 'POST', '/action', { command: 'inventory.drop potion 1', active: { worldId: 'world-one' } }));
    await rejected('A', 409, 'active_slot_mismatch', () => call('A', 'POST', '/save', { name: 'Overwrite', worldId: 'anthromyth' }));
    await rejected('A', 409, 'adventure_active', () => enter('A', two));
    await rejected('A', 409, 'adventure_mismatch', () => leave('A', two));

    assert.equal((await drop(one, 'one-drop')).status, 200);
    assert.equal((await leave('A', one, 'stale-leave')).status, 200);
    // Requests and keys of the adventure save, replayed against reality.
    await rejected('A', 409, 'active_slot_mismatch', () => drop(one, 'one-drop'));
    await rejected('A', 409, 'slot_changed', () => drop(null, 'one-drop'));
    await rejected('A', 409, 'slot_changed', () => enter('A', one, 'stale-enter'));
    assert.equal((await enter('A', two)).status, 200);
    await rejected('A', 409, 'slot_changed', () => leave('A', one, 'stale-leave'));
    assert.equal((await leave('A', two)).status, 200);
    assert.deepEqual(await engine.save('A'), reality.A);
  });

  test('concurrent entries into different worlds select exactly one', async () => {
    const mo = await companion();
    const slots = ['world-one', 'world-two'].map((worldId) => ({ worldId, characterId: mo.id }));
    const results = await Promise.all(slots.map((slot) => enter('A', slot)));
    assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
    const winner = slots[results.findIndex(({ status }) => status === 200)]!;
    assert.deepEqual(activeSlot(await engine.save('A')), winner);
    assert.equal((await leave('A', winner)).status, 200);
  });

  /** Start and open an adventure in the active save on the GM thread Engine reserved for it. */
  const openAdventure = async (account: Account, slot: Slot) => {
    await ok(account, 'POST', '/action', { command: 'explore.enter wilds', active: slot });
    const thread = (await engine.save(account)).game.pendingGmThreadId as string;
    assert.match(thread, /^gm:[A-Za-z0-9-]+$/);
    const operation = crypto.randomUUID();
    const started = await engine.tool(account, 'anify_start_adventure', { operation_id: operation, session_intent: 'new', area_id: 'wilds' }, { thread, operation });
    await engine.tool(account, 'anify_apply_gm_resolution', { operation_id: operation,
      resolution: { type: 'adventure', narrative: `Opening of ${slot.worldId}.`, choices: ['One', 'Two', 'Three'] } }, { thread, operation });
    return { thread, operation, started };
  };
  const check = async (account: Account, run: { thread?: string; operation?: string } = {}) => {
    const { game } = await engine.save(account);
    return engine.tool(account, 'roll_check', { adventure_session_id: game.adventure.sessionId, revision: game.resumeCheckpoint.revision,
      action: 'Search the wreck', action_kind: 'investigate', ability: 'INT(Investigation)', dc: 10, stakes: 'Find the log.' }, run);
  };
  const turn = (operation: string, narrative = 'The log is found.') => ({ operation_id: operation,
    resolution: { type: 'adventure', narrative, choices: ['One', 'Two', 'Three'] } });
  /** Every tool that reads or writes a save, called by a run that belongs to another save. */
  const assertRunRefused = async (account: Account, run: { thread?: string; operation?: string }) => {
    const unchanged = await engine.save(account);
    const operation_id = run.operation ?? crypto.randomUUID();
    for (const [name, args] of [
      ['anify_save_get', {}], ['anify_pending_turn_get', {}], ['anify_begin_operation', {}],
      ['anify_memory_search', { character: 'lynn' }],
      ['anify_memory_remember', { operation_id, character: 'lynn', memory: 'Leaked.' }],
      ['anify_start_adventure', { operation_id, session_intent: 'new', area_id: 'wilds' }],
      ['anify_start_adventure', { operation_id, session_intent: 'resume' }],
      ['roll_check', { adventure_session_id: 'stale', revision: 1, action: 'Act', action_kind: 'general', ability: 'INT', dc: 10, stakes: 'None' }],
      ['anify_apply_gm_resolution', turn(operation_id)],
      ['anify_game_action', { operation_id, command: 'inventory.drop potion 1' }],
      ['anify_save_initialize', { operation_id, name: 'X', profession: 'X', gender: 'X', force: true }],
      ['anify_generate_adventure_image', { adventure_session_id: 'stale', summary: 'x', prompt: 'x' }],
    ] as const) {
      await assert.rejects(engine.tool(account, name, args, run), /switched to another save/, name);
    }
    assert.deepEqual(await engine.save(account), unchanged);
  };

  test('a run that first reaches Engine after the player switched cannot read or change the new save', async () => {
    const mo = await companion();
    const one = { worldId: 'world-one', characterId: mo.id };
    const two = { worldId: 'world-two', characterId: mo.id };

    assert.equal((await enter('A', one)).status, 200);
    await ok('A', 'POST', '/action', { command: 'explore.enter wilds', active: one });
    const lateOne = (await engine.save('A')).game.pendingGmThreadId;
    await assert.rejects(engine.tool('A', 'anify_start_adventure', { operation_id: 'foreign', session_intent: 'new', area_id: 'wilds' }, { thread: 'gm:unreserved' }), /reserved/);
    assert.equal((await leave('A', one)).status, 200);
    await assertRunRefused('A', { thread: lateOne });

    assert.equal((await enter('A', two)).status, 200);
    const lateTwo = (await engine.save('A')).game.pendingGmThreadId;
    assert.ok(lateTwo, 'an unbound prologue reserves its thread too');
    await assertRunRefused('A', { thread: lateOne });
    await assertRunRefused('A', { thread: reality.A.game.adventure.gmThreadId });
    await assert.rejects(engine.tool('A', 'anify_start_adventure', { operation_id: 'foreign-2', session_intent: 'resume' }, { thread: 'gm:unreserved' }), /reserved/);
    assert.equal((await leave('A', two)).status, 200);
    assert.equal((await enter('A', one)).status, 200);
    await assertRunRefused('A', { thread: lateTwo });

    // Back in their own saves, both reserved threads still work.
    await engine.tool('A', 'anify_start_adventure', { operation_id: 'late-one', session_intent: 'new', area_id: 'wilds' }, { thread: lateOne });
    const bound = await engine.save('A');
    assert.equal(bound.game.adventure.gmThreadId, lateOne);
    assert.equal(Object.hasOwn(bound.game, 'pendingGmThreadId'), false);
    assert.equal((await leave('A', one)).status, 200);
    assert.equal((await enter('A', two)).status, 200);
    await engine.tool('A', 'anify_start_adventure', { operation_id: 'late-two', session_intent: 'resume' }, { thread: lateTwo });
    assert.equal((await engine.save('A')).game.adventure.gmThreadId, lateTwo);
    assert.equal((await leave('A', two)).status, 200);
    assert.deepEqual(await engine.save('A'), reality.A);
  });

  test('Web continues a companion adventure that native Codex started, on the thread Engine reserved', async () => {
    const mo = await companion();
    const one = { worldId: 'world-one', characterId: mo.id };
    assert.equal((await enter('A', one)).status, 200);
    await ok('A', 'POST', '/action', { command: 'explore.enter wilds', active: one });
    const thread = (await engine.save('A')).game.pendingGmThreadId;
    await engine.tool('A', 'anify_start_adventure', { operation_id: 'native-start', session_intent: 'new', area_id: 'wilds' });
    await engine.tool('A', 'anify_apply_gm_resolution', turn('native-start', 'The gate opens.'));
    const native = await engine.save('A');
    assert.deepEqual([native.game.adventure.gmThreadId, native.game.pendingGmThreadId], [null, thread]);
    await assert.rejects(engine.tool('A', 'anify_start_adventure', { operation_id: 'web-foreign', session_intent: 'resume' }, { thread: 'gm:unreserved' }), /reserved/);
    await engine.tool('A', 'anify_start_adventure', { operation_id: 'web-resume', session_intent: 'resume' }, { thread });
    const checked = await check('A', { thread });
    await engine.tool('A', 'anify_apply_gm_resolution', turn(checked.operation_id), { thread });
    const { game } = await engine.save('A');
    assert.deepEqual([game.adventure.gmThreadId, game.adventure.turnCount, Object.hasOwn(game, 'pendingGmThreadId')], [thread, 2, false]);
    assert.equal((await leave('A', one)).status, 200);
  });

  test('the GM plays with the player and companion only, and no turn crosses saves', async () => {
    const mo = await companion();
    const one = { worldId: 'world-one', characterId: mo.id };
    const two = { worldId: 'world-two', characterId: mo.id };
    assert.equal((await enter('A', one)).status, 200);
    const { thread, operation, started } = await openAdventure('A', one);
    assert.deepEqual(started.save.game.adventure.partyCharacterIds, [mo.id]);
    const party = { player: { name: 'Player A', gender: '', profession: '', other: '' },
      companion: { ...mo, characterId: mo.id, relation: null } };
    assert.deepEqual(started.party, party);

    const checked = await check('A', { thread });
    assert.deepEqual(checked.party, party, 'the per-turn tool carries the identities without another read');
    await rejected('A', 409, 'pending_turn', () => leave('A', one));
    await engine.reload();
    await rejected('A', 409, 'pending_turn', () => leave('A', one));
    const committed = await engine.tool('A', 'anify_apply_gm_resolution', { ...turn(checked.operation_id),
      resolution: { ...turn('').resolution, relationChanges: [{ characterId: mo.id, favorability: 12, summary: 'Trusts the player.' }] } }, { thread });
    assert.equal(committed.save.game.narrative.characterRelations[mo.id].favorability, 12);
    const played = await engine.save('A');

    assert.equal((await leave('A', one)).status, 200);
    assert.equal((await enter('A', two)).status, 200);
    const other = await engine.save('A');
    assert.deepEqual(other.game.narrative.characterRelations, {});
    // Native Codex sends no thread header; its operation and session still belong to world one.
    await assertRunRefusedWithout(checked.operation_id, operation, played.game.adventure.sessionId);
    assert.equal((await leave('A', two)).status, 200);
    assert.equal((await enter('A', one)).status, 200);
    assert.deepEqual(await engine.save('A'), played);
    const next = await check('A', { thread });
    await engine.tool('A', 'anify_apply_gm_resolution', turn(next.operation_id), { thread });
    assert.equal((await leave('A', one)).status, 200);
    assert.deepEqual(await engine.save('A'), reality.A);
  });

  async function assertRunRefusedWithout(checked: string, opening: string, sessionId: string) {
    const unchanged = await engine.save('A');
    for (const id of [checked, opening]) {
      await assert.rejects(engine.tool('A', 'anify_apply_gm_resolution', turn(id)), /switched to another save/);
      await assert.rejects(engine.tool('A', 'anify_game_action', { operation_id: id, command: 'inventory.drop potion 1' }), /switched to another save/);
    }
    await assert.rejects(engine.tool('A', 'roll_check', { adventure_session_id: sessionId, revision: 1, action: 'Act', action_kind: 'general', ability: 'INT', dc: 10, stakes: 'None' }), /switched to another save/);
    await assert.rejects(engine.tool('A', 'anify_save_initialize', { operation_id: crypto.randomUUID(), name: 'X', profession: 'X', gender: 'X', force: true }), /companion adventure is active/);
    assert.deepEqual(await engine.save('A'), unchanged);
  }

  test('the image model receives both identities in the actual render request', async () => {
    const mo = await companion('A tall fox with a red scarf.');
    const one = { worldId: 'world-one', characterId: mo.id };
    assert.equal((await enter('A', one)).status, 200);
    const { thread } = await openAdventure('A', one);
    const sessionId = (await engine.save('A')).game.adventure.sessionId;
    const image = { adventure_session_id: sessionId, summary: 'On the pier.', prompt: 'Two figures on a pier.' };
    const task = await engine.tool('A', 'anify_generate_adventure_image', image, { thread });
    assert.equal((await engine.tool('A', 'anify_generate_adventure_image', image, { thread })).task_id, task.task_id, 'a retry reuses the paid task');
    const deadline = Date.now() + 10_000;
    const sent = () => engine.renders.find((render) => render.prompt_id === task.task_id);
    while (!sent() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 100));
    const payload = JSON.stringify(sent());
    for (const text of ['Two figures on a pier.', 'Player A', 'Mo, the player\'s companion: A tall fox with a red scarf.']) assert.ok(payload.includes(text), text);
    assert.doesNotMatch(payload, /Lynn/);

    assert.equal((await engine.request('B', 'GET', `/api/v1/adventure-media/${task.task_id}`)).status, 404);
    const foreign = await (await engine.request('B', 'GET', `/api/v1/adventure-media?adventure_session_id=${sessionId}`)).json() as { tasks: unknown[] };
    assert.deepEqual(foreign.tasks, []);
    assert.equal((await leave('A', one)).status, 200);
    await assert.rejects(engine.tool('A', 'anify_generate_adventure_image', image), /does not match the current save/);
    const history = await (await engine.request('A', 'GET', `/api/v1/adventure-media?adventure_session_id=${sessionId}`)).json() as { tasks: Array<{ task_id: string }> };
    assert.deepEqual(history.tasks.map(({ task_id }) => task_id), [task.task_id], 'the owner keeps the finished work');
  });

  test('character memories of the same character stay in the save they were made in', async () => {
    const twins = [await companion(), await companion()];
    const slots = [{ worldId: 'world-one', characterId: twins[0]!.id }, { worldId: 'world-one', characterId: twins[1]!.id }, { worldId: 'world-two', characterId: twins[0]!.id }];
    const recall = async (character = 'lynn') => (await engine.tool('A', 'anify_memory_search', { character })).memories.map(({ memory }: { memory: string }) => memory);
    const inReality = await recall();
    assert.deepEqual(inReality, ['Reality memory A.']);
    for (const [index, slot] of slots.entries()) {
      assert.equal((await enter('A', slot)).status, 200);
      assert.deepEqual(await recall(), []);
      await engine.tool('A', 'anify_memory_remember', { operation_id: `twin-${index}`, character: 'lynn', memory: `Memory ${index}.` });
      await engine.tool('A', 'anify_memory_remember', { operation_id: `twin-own-${index}`, character: slot.characterId, memory: `Own ${index}.` });
      assert.equal((await leave('A', slot)).status, 200);
      await assert.rejects(engine.tool('A', 'anify_memory_remember', { operation_id: `twin-${index}`, character: 'lynn', memory: `Memory ${index}.` }), /switched to another save/);
      assert.deepEqual(await recall(), inReality);
    }
    await engine.reload();
    for (const [index, slot] of slots.entries()) {
      assert.equal((await enter('A', slot)).status, 200);
      assert.deepEqual(await recall(), [`Memory ${index}.`]);
      assert.deepEqual(await recall(slot.characterId), [`Own ${index}.`]);
      assert.equal((await leave('A', slot)).status, 200);
    }
    assert.deepEqual(await recall(), inReality);
    const long = (length: number) => engine.tool('A', 'anify_memory_remember', { operation_id: `long-${length}`, character: 'lynn', memory: '记'.repeat(length) });
    await assert.rejects(long(1001), /memory holds at most 1000 characters/);
    assert.deepEqual(await recall(), inReality);
    await long(1000);
  });

  test('closing or republishing a world never traps the player or replaces saved progress', async () => {
    const publish = (revision: number, change: (world: ReturnType<typeof companionWorld>) => void = () => {}) => {
      const world = companionWorld('seasonal');
      change(world);
      return engine.publish(...publishedWorld(world, revision));
    };
    const close = (world: ReturnType<typeof companionWorld>) => { world.world.available = false; };
    const listed = async () => (await (await engine.request('B', 'GET', '/api/v1/worlds?language=en')).json() as Array<{ id: string }>).some(({ id }) => id === 'seasonal');
    const mo = await companion();
    const slot = { worldId: 'seasonal', characterId: mo.id };

    await publish(1, close);
    assert.equal(await listed(), false);
    await rejected('B', 404, 'world_not_available', () => enter('B', slot));
    await rejected('B', 409, 'save_already_initialized', () => call('B', 'POST', '/save', { name: 'Direct', worldId: 'seasonal' }));
    await publish(2);
    assert.equal(await listed(), true);
    assert.equal((await enter('B', slot)).status, 200);
    const { thread } = await openAdventure('B', slot);
    const checked = await check('B', { thread });
    await rejected('B', 409, 'pending_turn', () => leave('B', slot));

    // Closed with a turn still pending: leaving works and keeps both the save and the turn.
    await publish(3, close);
    const progress = await engine.save('B');
    assert.equal((await leave('B', slot)).status, 200);
    assert.deepEqual(await engine.save('B'), reality.B);
    await rejected('B', 404, 'world_not_available', () => enter('B', slot));

    // Reopened without the saved area: a clear conflict, not a fresh save over the old one.
    await publish(4, (world) => { world.areas[1]!.id = 'renamed'; world.areas[0]!.connectedAreas = ['renamed']; });
    await rejected('B', 409, 'world_revision_conflict', () => enter('B', slot));
    await publish(5, (world) => { world.areas[0]!.name = 'Renamed Town'; });
    assert.equal((await enter('B', slot)).status, 200);
    assert.deepEqual(await engine.save('B'), progress);
    const recovered = await check('B', { thread });
    assert.deepEqual([recovered.status, recovered.operation_id], ['recovered', checked.operation_id]);
    await engine.tool('B', 'anify_apply_gm_resolution', turn(checked.operation_id), { thread });

    // Republished incompatibly while the player is inside, with and without a pending turn.
    const inside = await check('B', { thread });
    await publish(6, (world) => { world.areas[1]!.id = 'renamed'; world.areas[0]!.connectedAreas = ['renamed']; });
    await rejected('B', 409, 'world_revision_conflict', () => call('B', 'POST', '/action', { command: 'inventory.drop potion 1', active: slot }));
    await assert.rejects(engine.tool('B', 'anify_apply_gm_resolution', turn(inside.operation_id), { thread }), /no longer contains this save/);
    const stuck = await engine.save('B');
    assert.equal((await leave('B', slot)).status, 200);
    assert.deepEqual(await engine.save('B'), reality.B);
    await publish(7);
    assert.equal((await enter('B', slot)).status, 200);
    assert.deepEqual(await engine.save('B'), stuck);
    await engine.tool('B', 'anify_apply_gm_resolution', turn(inside.operation_id), { thread });
    assert.equal((await leave('B', slot)).status, 200);
  });

  test('a draft is entered by its ID only, and the next draft replaces it even in the middle of a turn', async () => {
    const publish = (id: string) => engine.publish(...publishedWorld(companionWorld(id)));
    const drafts = ['draft-lamp-1', 'draft-lamp-2', 'draft-lamp-3'];
    for (const id of drafts) await publish(id);
    assert.doesNotMatch(await (await engine.request('A', 'GET', '/api/v1/worlds?language=en')).text(), /draft-/);
    assert.equal((await engine.request('A', 'GET', '/api/v1/worlds/draft-lamp-1/metadata')).status, 200);

    const mo = await companion();
    const [first, second, third, formal] = [...drafts, 'world-one'].map((worldId) => ({ worldId, characterId: mo.id }));
    const drop = (slot: Slot) => ok('A', 'POST', '/action', { command: 'inventory.drop potion 1', active: slot });
    const potions = async () => (await engine.save('A')).game.inventory[0].quantity;
    assert.equal((await enter('A', formal)).status, 200);
    await drop(formal);
    await rejected('A', 409, 'adventure_active', () => enter('A', first));
    assert.equal((await leave('A', formal)).status, 200);

    assert.equal((await enter('A', first)).status, 200);
    await drop(first);
    const { thread } = await openAdventure('A', first);
    const checked = await check('A', { thread });
    assert.equal((await enter('A', second)).status, 200);
    assert.equal(await potions(), 5, 'the changed world begins anew');
    await assert.rejects(engine.tool('A', 'anify_apply_gm_resolution', turn(checked.operation_id), { thread }), /switched to another save/);

    // The same draft goes on with its save, also when the player left in the middle of a turn, and the save of the one before is gone.
    await drop(second);
    const { thread: secondThread } = await openAdventure('A', second);
    const late = await check('A', { thread: secondThread });
    assert.equal((await leave('A', second)).status, 200);
    await assert.rejects(engine.tool('A', 'anify_apply_gm_resolution', turn(late.operation_id), { thread: secondThread }), /switched to another save/);
    assert.deepEqual(await engine.save('A'), reality.A);
    assert.equal((await enter('A', second)).status, 200);
    assert.equal(await potions(), 4);
    assert.equal((await leave('A', second)).status, 200);
    assert.deepEqual((await leave('A', first)).body, { error: 'adventure_mismatch' });

    // A draft that has expired holds nobody, on the way out or into the next one.
    assert.equal((await enter('A', second)).status, 200);
    await engine.unpublish('trials:worlds:draft-lamp-2');
    assert.equal((await enter('A', third)).status, 200);
    await engine.unpublish('trials:worlds:draft-lamp-3');
    assert.equal((await leave('A', third)).status, 200);

    assert.deepEqual(await engine.save('A'), reality.A);
    assert.equal((await enter('A', formal)).status, 200);
    assert.equal(await potions(), 4, 'the save of a published world is kept');
    assert.equal((await leave('A', formal)).status, 200);
  });

  test('a world of the repository is listed in both languages and played with a companion', async () => {
    const mo = await companion();
    const { worldId, locales } = sampleWorld();
    const key = `worlds:${worldId}:published`;
    await engine.publish(key, JSON.stringify({ ...sampleWorld(), revision: 1 }));
    for (const language of ['zh', 'en'] as const) {
      const listed = await (await engine.request('A', 'GET', `/api/v1/worlds?language=${language}`)).json() as Array<{ id: string; name: string }>;
      assert.equal(listed.find(({ id }) => id === worldId)?.name, locales[language].metadata.world.name);
    }
    const slot = { worldId, characterId: mo.id };
    assert.equal((await enter('A', slot)).status, 200);
    // Its prologue opens on entry, so there is an adventure to resume and none to start.
    const thread = (await engine.save('A')).game.pendingGmThreadId as string;
    await engine.tool('A', 'anify_start_adventure', { operation_id: 'sample-opening', session_intent: 'resume' }, { thread });
    const { operation_id } = await check('A', { thread });
    await engine.tool('A', 'anify_apply_gm_resolution', turn(operation_id), { thread });
    assert.deepEqual((await engine.save('A')).game.pendingQuestOffers.map(({ id }: { id: string }) => id), ['cut-page'], 'Engine itself gives the quest of the first step');
    assert.equal((await engine.save('A')).game.adventure.turnCount, 2);
    assert.equal((await leave('A', slot)).status, 200);
    await engine.unpublish(key);
  });

  test('reality is created once, only in its own world, and only an explicit reset makes room for another', async () => {
    const create = (key?: string, body: Record<string, unknown> = {}) => call('C', 'POST', '/save', { name: 'Player C', worldId: 'anthromyth', language: 'en', ...body }, key);
    const pendingTurn = async () => (await engine.tool('C', 'anify_pending_turn_get')).turn;
    const initialize = (args: Record<string, unknown> = {}) => engine.tool('C', 'anify_save_initialize', { operation_id: crypto.randomUUID(), name: 'X', profession: 'X', gender: 'X', ...args });
    const refuseOtherWorlds = async () => {
      const unchanged = [await engine.save('C'), await pendingTurn()];
      for (const world_id of ['world-one', 'world-two', 'unpublished', '', null]) {
        for (const force of [false, true]) await assert.rejects(initialize({ world_id, force }), /Reality exists only in anthromyth/);
      }
      assert.deepEqual([await engine.save('C'), await pendingTurn()], unchanged);
    };
    // Open worlds are no way around entering them with a companion.
    for (const worldId of ['world-one', 'world-two', 'unpublished', '']) await rejected('C', 409, 'world_switch_requires_enter', () => create(undefined, { worldId }));
    await refuseOtherWorlds();
    assert.equal(await engine.save('C'), null);
    assert.equal((await initialize()).save.game.worldId, 'anthromyth', 'the GM entry defaults to reality');
    await ok('C', 'DELETE', '/save');
    assert.equal((await call('C', 'POST', '/save', { name: 'Player C', language: 'en' })).body.record.game.worldId, 'anthromyth', 'and so does the Web entry');
    await ok('C', 'DELETE', '/save');

    // Two tabs and a retry race to create the first save.
    const keys = ['init-1', 'init-1', 'init-2', 'init-3'];
    const results = await Promise.all(keys.map((key) => create(key)));
    const winner = keys[results.findIndex(({ status }) => status === 200)]!;
    for (const [index, { status, body }] of results.entries()) {
      if (keys[index] === winner) assert.deepEqual([status, body.record], [200, await engine.save('C')]);
      else assert.deepEqual([status, body], [409, { error: 'save_already_initialized' }]);
    }

    const mo = await companion();
    const one = { worldId: 'world-one', characterId: mo.id };
    assert.equal((await enter('C', one)).status, 200);
    await ok('C', 'POST', '/action', { command: 'inventory.drop potion 2', active: one });
    const adventure = await engine.save('C');
    await rejected('C', 409, 'active_slot_mismatch', () => create());
    assert.equal((await leave('C', one)).status, 200);

    // Reality progresses to a checked turn; a landing page left open, and the original request, must not disturb it.
    await engine.tool('C', 'anify_game_action', { operation_id: 'c-enter', command: 'explore.enter wilds' });
    await engine.tool('C', 'anify_start_adventure', { operation_id: 'c-start', session_intent: 'new', area_id: 'wilds' });
    await engine.tool('C', 'anify_apply_gm_resolution', turn('c-start', 'Reality opening.'));
    const checked = await check('C');
    const progress = await engine.save('C');
    const pending = await pendingTurn();
    assert.equal(pending.operation_id, checked.operation_id);
    const stale = [() => create(), () => create('double-click'), () => create('double-click'), () => create(undefined, { worldId: 'world-one' })];
    for (const request of stale) await rejected('C', 409, 'save_already_initialized', request);
    const replay = await create(winner);
    assert.equal(replay.status, 200);
    assert.equal(replay.body.record.game.adventure, null, 'the retry answers with its original result');
    await assert.rejects(initialize(), /already exists/);
    await assert.rejects(initialize({ world_id: 'anthromyth' }), /already exists/);
    await refuseOtherWorlds();
    await engine.reload();
    assert.deepEqual([await engine.save('C'), await pendingTurn()], [progress, pending]);
    await engine.tool('C', 'anify_apply_gm_resolution', turn(checked.operation_id));
    assert.equal((await enter('C', one)).status, 200);
    assert.deepEqual(await engine.save('C'), adventure);
    assert.equal((await leave('C', one)).status, 200);

    // An authorized GM replacement renews reality but keeps the adventures.
    await initialize({ name: 'Renewed', world_id: 'anthromyth', force: true });
    assert.equal((await engine.save('C')).profile.name, 'Renewed');
    assert.equal((await enter('C', one)).status, 200);
    assert.deepEqual(await engine.save('C'), adventure);
    assert.equal((await leave('C', one)).status, 200);

    // Settings resets with DELETE, after which the landing page creates again.
    await ok('C', 'DELETE', '/save');
    assert.equal(await engine.save('C'), null);
    assert.equal((await create('after-reset')).status, 200);
    await rejected('C', 409, 'save_already_initialized', () => create(winner));
  });

  test('a player inside a world whose publication disappears can leave with a pending turn and lose nothing', async () => {
    const [key, value] = publishedWorld(companionWorld('vanishing'));
    await engine.publish(key, value);
    const mo = await companion();
    const slot = { worldId: 'vanishing', characterId: mo.id };
    assert.equal((await enter('A', slot)).status, 200);
    const { thread } = await openAdventure('A', slot);
    const checked = await check('A', { thread });
    const progress = await engine.save('A');

    await engine.unpublish(key);
    const drop = () => call('A', 'POST', '/action', { command: 'inventory.drop potion 1', active: slot }, 'vanished-drop');
    await rejected('A', 404, 'world_not_available', drop);
    await assert.rejects(engine.tool('A', 'anify_apply_gm_resolution', turn(checked.operation_id), { thread }), /Published world not found/);
    assert.deepEqual(await engine.save('A'), progress);
    assert.equal((await leave('A', slot)).status, 200);
    assert.deepEqual(await engine.save('A'), reality.A);
    await rejected('A', 404, 'world_not_available', () => enter('A', slot));
    await engine.reload();
    await rejected('A', 404, 'world_not_available', () => enter('A', slot));

    await engine.publish(key, value);
    assert.equal((await enter('A', slot)).status, 200);
    assert.deepEqual(await engine.save('A'), progress);
    assert.equal((await engine.tool('A', 'anify_pending_turn_get', {}, { thread })).turn.operation_id, checked.operation_id);
    await engine.tool('A', 'anify_apply_gm_resolution', turn(checked.operation_id), { thread });
    assert.equal((await drop()).status, 200, 'the refused action left no receipt, so its retry runs once the world is back');
    assert.equal((await leave('A', slot)).status, 200);
    assert.deepEqual(await engine.save('A'), reality.A);
  });

  test('the fixture refuses any configuration that could reach shared storage', () => {
    const local = { cf: false, host: '127.0.0.1', outboundService() {}, resourcePersistencePath: engine.storage,
      kvNamespaces: { WORLD_DATA: 'local-worlds' }, r2Buckets: {}, durableObjects: { USER_STATE: { className: 'UserStateDO' } } };
    assertLocalOnly(local);
    for (const change of [
      { kvNamespaces: { WORLD_DATA: '0123456789abcdef0123456789abcdef' } },
      { kvNamespaces: { WORLD_DATA: { id: 'local-worlds', remoteProxyConnectionString: 'https://example.invalid' } } },
      { durableObjects: { USER_STATE: { className: 'UserStateDO', scriptName: 'anify-engine-mcp-preview' } } },
      { serviceBindings: { USER_STATE: 'anify-engine-mcp-preview' } },
      { outboundService: undefined }, { host: '0.0.0.0' }, { cf: true }, { resourcePersistencePath: '.wrangler/state' },
    ]) assert.throws(() => assertLocalOnly({ ...local, ...change }));
  });
});

test('the painting preserves a bound reality adventure through companion play and a restart', async (t) => {
  const [key, value] = publishedWorld(companionWorld('anthromyth', { prologue: true }));
  const engine = await startLocalEngine({ worlds: [{ key, value }] });
  t.after(async () => {
    await engine.dispose();
    assert.deepEqual(engine.refused, []);
  });
  const post = (path: string, body: unknown, id: string = crypto.randomUUID()) =>
    engine.request('C', 'POST', '/api/v1/player/' + path, body, { 'idempotency-key': id });
  const paint = () => post('prologue', { active: null }, 'painting-click');
  const get = async () => (await engine.request('C', 'GET', '/api/v1/player/save')).json() as Promise<any>;
  assert.equal((await paint()).status, 409);
  assert.equal((await post('save', { name: 'Mira' })).status, 200);
  assert.equal((await get()).prologue, 'available');
  assert.equal((await engine.request('C', 'POST', '/api/v1/player/prologue', { active: null }, { authorization: '' })).status, 401);
  assert.equal((await get()).record.game.adventure, null);
  const opened = await Promise.all([paint(), paint(), post('prologue', { active: null })]);
  for (const response of opened) assert.equal(response.status, 200);
  const initial = await get();
  assert.equal(initial.record.turn_log.length, 1);
  assert.equal(initial.record.game.adventure.prologueStep, 0);
  const thread = initial.record.game.pendingGmThreadId;
  await engine.tool('C', 'anify_start_adventure', { operation_id: 'bind', session_intent: 'resume' }, { thread });
  const original = await get();
  assert.equal(original.record.game.adventure.gmThreadId, thread);
  assert.equal(original.prologue, 'resume');
  assert.equal(original.pending, false);
  const slot = { worldId: 'world-two', characterId: 'lyra' };
  assert.equal((await post('adventure/enter', { ...slot, language: 'en' })).status, 200);
  const other = await get();
  assert.equal(other.prologue, 'unavailable');
  assert.equal(other.record.game.adventure.prologueStep, 0);
  assert.equal((await paint()).status, 409);
  assert.deepEqual(await get(), other);
  // The run that should have presented this opening never reached Engine, so the player's own run attaches the thread.
  const run = { operation: 'companion-choice', thread: other.record.game.pendingGmThreadId };
  await engine.tool('C', 'anify_start_adventure', { operation_id: run.operation, session_intent: 'resume' }, run);
  const { adventure, resumeCheckpoint } = (await engine.save('C')).game;
  const check = await engine.tool('C', 'roll_check', { adventure_session_id: adventure.sessionId, revision: resumeCheckpoint.revision,
    action: adventure.choices[0], action_kind: 'general', ability: 'INT', dc: 10, stakes: 'None.' }, run);
  await engine.tool('C', 'anify_generate_adventure_image', { adventure_session_id: adventure.sessionId, operation_id: check.operation_id, summary: 'A door.', prompt: 'A door.' }, run);
  await engine.tool('C', 'anify_apply_gm_resolution', { operation_id: check.operation_id,
    resolution: { type: 'adventure', narrative: 'The choice is played.', choices: ['One', 'Two', 'Three'] } }, run);
  assert.equal((await engine.save('C')).turn_log.length, 2);
  assert.equal((await post('adventure/leave', slot)).status, 200);
  await engine.reload();
  assert.deepEqual(await get(), original);
  assert.deepEqual(await (await paint()).json(), original);
  assert.deepEqual(await (await post('prologue', { active: null })).json(), original);
});
