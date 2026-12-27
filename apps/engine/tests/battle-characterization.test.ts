import assert from 'node:assert/strict';
import test from 'node:test';

import { enemyTurn, playerAttack } from '../src/combat-engine.ts';
import type { GameEngine } from '../src/engine.ts';
import { grantItem, grantSkill } from '../src/app/actions/grants.ts';
import type { WorldMetadata } from '@anify/module-contract';
import { consumable, createEngine, gameWorld, MemoryStateStorage, resolveTurn, startBattle, withRandom } from './helpers/game-engine.ts';

const attributes = { strength: 3, agility: 2, intelligence: 1, charisma: 1, perception: 1 };
const inBattle = { type: 'in_battle' } as const;
const onTarget = [inBattle, { type: 'target_required' }, { type: 'target_alive' }] as const;

function battleWorld(quests: unknown[] = []): WorldMetadata {
  return gameWorld({
    equipment: [{ id: 'sword', name: 'Sword', type: 'weapon', rarity: 'common', icon: '', level: 1, stats: [{ name: 'ATK', value: 4 }], description: '' }],
    items: [
      consumable('health-potion', { name: 'Health Potion', useAction: { target: 'self', conditions: [inBattle], effects: [{ type: 'heal', amount: 30 }] } }),
      consumable('battle-bomb', { useAction: { target: 'enemy_single', conditions: [...onTarget], effects: [{ type: 'damage', amount: 20, damageType: 'physical' }] } }),
      consumable('field-tonic', { useAction: { target: 'self', conditions: [{ type: 'in_field' }], effects: [{ type: 'heal', amount: 20 }] } }),
      consumable('sealed-tonic'),
    ],
    quests,
    grimoire: [
      { id: 'fireball', name: 'Fireball', description: '', icon: 'fire', type: 'active', element: 'fire', playerLearnable: true, action: {
        target: 'enemy_single', cooldownTurns: 3,
        conditions: [...onTarget, { type: 'cooldown_ready' }, { type: 'resource_enough', resource: 'mp', amount: 15 }],
        effects: [{ type: 'resource_delta', resource: 'mp', amount: -15 }, { type: 'damage', amount: 25, damageType: 'magical', includeAttackScaling: false }],
      } },
      { id: 'power-strike', name: 'Power Strike', description: '', icon: 'sword', type: 'active', element: 'neutral', playerLearnable: true, action: {
        target: 'enemy_single', cooldownTurns: 2, conditions: [...onTarget, { type: 'cooldown_ready' }],
        effects: [{ type: 'damage', amount: 5, damageType: 'physical', includeAttackScaling: true }],
      } },
    ],
    enemies: [
      { id: 'goblin', name: 'Goblin', description: '', level: 3, health: 50, attributes: { ...attributes, strength: 8, agility: 5 }, abilities: [], drops: [], experience: 120, gold: 5 },
      { id: 'slime', name: 'Slime', description: '', level: 1, health: 20, attributes, abilities: [], drops: [], experience: 5, gold: 2 },
    ],
  } as unknown as Partial<WorldMetadata>);
}

async function inAdventure(language: 'en' | 'zh' = 'en') {
  const engine = await createEngine(battleWorld(), { language });
  assert.equal(engine.startAdventure('road').success, true);
  return { engine, save: engine.getSave()! };
}

/** Start a battle whose enemy falls to the first hit. */
function defeat(engine: GameEngine, enemyId: string, action = 'attack') {
  startBattle(engine, enemyId);
  engine.getSave()!.battleState!.enemies[0]!.hp = 1;
  const result = withRandom(0.5, () => engine.dispatch(`battle.${action} ${enemyId}`));
  assert.equal(result.success, true, result.message);
  return result;
}

const quantity = (engine: GameEngine, itemId: string) => engine.getSave()!.inventory.find((entry) => entry.itemId === itemId)?.quantity;

test('a GM turn starts a battle only with a known enemy, without choices and without ending the adventure', async () => {
  const { engine, save } = await inAdventure();
  const { revision } = save.resumeCheckpoint;
  for (const [resolution, message] of [
    [{ choices: [], battle: { enemyId: 'missing-enemy' } }, /Enemy "missing-enemy" not found/],
    [{ choices: [], battle: { enemyId: 'goblin' }, adventureEnd: { reason: 'completed', destinationAreaId: 'town' } }, /cannot start a battle and end the adventure/],
    [{ battle: { enemyId: 'goblin' } }, /zero for battle\/end/],
  ] as const) {
    const refused = resolveTurn(engine, resolution as never);
    assert.equal(refused.success, false);
    assert.match(refused.message, message);
    assert.equal(save.battleState, null);
    assert.equal(save.resumeCheckpoint.revision, revision);
  }
  startBattle(engine, 'goblin');
  assert.equal(save.battleState?.enemies[0]?.id, 'goblin');
  assert.equal(save.resumeCheckpoint.stateNode, 'battle.await_action');
  assert.equal(save.resumeCheckpoint.revision, revision + 1);
});

test('a GM turn cannot start a battle with an enemy too strong for the player, and is told whom to take', async () => {
  const { engine, save } = await inAdventure();
  const world = engine.getWorld()!;
  const [goblin, slime] = world.enemies!;
  world.enemies = [goblin!, { ...goblin!, id: 'ogre', level: 4 }, slime!];
  const fight = (enemyId: string) => resolveTurn(engine, { choices: [], battle: { enemyId } });
  const refused = fight('ogre');
  assert.deepEqual([refused.success, save.battleState], [false, null]);
  assert.match(refused.message, /"ogre" has level 4, and a player of level 1 .*instead: "goblin" \(level 3\), "slime" \(level 1\)\./);
  world.areas.find(({ id }) => id === save.currentAreaId)!.encounterEnemyIds = ['ogre', 'slime'];
  assert.match(fight('ogre').message, /instead: "slime" \(level 1\)\./, 'the enemies of the place come first');

  // The weakest enemy of a world is always allowed, and so is the battle of a prologue.
  save.adventure!.prologueStep = 0;
  assert.equal(fight('ogre').success, true);
  save.battleState = null;
  save.adventure!.prologueStep = null;
  world.enemies = [{ ...goblin!, level: 9 }];
  assert.equal(fight('goblin').success, true);
});

test('an attack and its counterattack report the damage that the save lost, in the language of the save', async () => {
  for (const language of ['en', 'zh'] as const) {
    const { engine, save } = await inAdventure(language);
    startBattle(engine, 'goblin');
    const before = structuredClone(save.battleState!);
    assert.equal(before.playerCombatant.name, language === 'zh' ? '玩家' : 'Player');
    const events = withRandom(0.5, () => engine.dispatch('battle.attack goblin')).data!.battleEvents!;
    const after = save.battleState!;
    assert.deepEqual(events.map((event) => [event.actorId, event.targetId, event.type, event.type === 'damage' && event.amount]), [
      ['player', 'goblin', 'damage', before.enemies[0]!.hp - after.enemies[0]!.hp],
      ['goblin', 'player', 'damage', before.playerCombatant.hp - after.playerCombatant.hp],
    ]);
    assert.ok(after.enemies[0]!.hp < before.enemies[0]!.hp && after.playerCombatant.hp < before.playerCombatant.hp);
    assert.equal(save.player.hp, after.playerCombatant.hp);
    assert.equal(after.turn, before.turn + 1);
    assert.match(events[1]!.text, language === 'zh' ? /攻击你，造成/ : /attacks you for/);
  }
});

test('invalid basic attack targets do not consume a turn or trigger a counterattack', async () => {
  const { engine, save } = await inAdventure();
  startBattle(engine, 'goblin');
  const before = structuredClone(save.battleState);
  const result = engine.dispatch('battle.attack missing-enemy');
  assert.deepEqual([result.success, result.stateChanged], [false, false]);
  assert.deepEqual(save.battleState, before);
});

test('victory ends the battle with rewards, a level, the final event and a record of the enemy', async () => {
  const { engine, save } = await inAdventure('zh');
  const { gold, exp } = save.player;
  const result = defeat(engine, 'goblin');
  assert.match(result.message, /战斗胜利/);
  assert.deepEqual(result.data!.battleEvents!.map((event) => event.targetId), ['goblin']);
  assert.equal(save.battleState, null);
  assert.deepEqual([save.player.gold, save.player.exp, save.player.level], [gold + 5, exp + 120, 2]);
  assert.deepEqual(save.narrative.adventureProgress.road?.defeatedEnemies, ['goblin']);
});

test('death in battle ends the adventure and returns to its origin town', async () => {
  const { engine, save } = await inAdventure();
  startBattle(engine, 'goblin');
  save.player.hp = save.battleState!.playerCombatant.hp = 1;
  const result = withRandom(0.5, () => engine.dispatch('battle.attack goblin'));
  assert.equal(result.success, true);
  assert.match(result.message, /You died\.\.\./);
  assert.deepEqual([result.data?.defeat, result.data?.autoResolved, result.data?.returnAreaId], [true, true, 'town']);
  assert.deepEqual([save.battleState, save.adventure, save.currentAreaId], [null, null, 'town']);
  assert.ok(save.player.hp > 0);
});

test('a skill damages its target and waits for its cooldown', async () => {
  const { engine, save } = await inAdventure();
  assert.equal(grantSkill(engine.getWorld()!, save, 'power-strike').success, true);
  startBattle(engine, 'goblin');
  assert.equal(withRandom(0.5, () => engine.dispatch('battle.skill power-strike goblin')).success, true);
  const { hp } = save.battleState!.enemies[0]!;
  assert.ok(hp < 50);
  assert.equal(engine.dispatch('battle.skill power-strike goblin').success, false);
  assert.equal(save.battleState!.enemies[0]!.hp, hp);
});

test('grantSkill takes only abilities of the world, once each', async () => {
  const { engine, save } = await inAdventure();
  const unknown = grantSkill(engine.getWorld()!, save, 'shadow-bloom');
  assert.equal(unknown.success, false);
  assert.match(unknown.failureReason ?? '', /not found in world grimoire/);
  for (const stateChanged of [true, false]) {
    const granted = grantSkill(engine.getWorld()!, save, 'power-strike');
    assert.deepEqual([granted.success, granted.stateChanged], [true, stateChanged]);
  }
  assert.deepEqual(save.learnedSkills, ['power-strike']);
});

test('a level teaches the active, learnable skills up to it, and the next battle can use them', async () => {
  const world = battleWorld();
  const [fireball, strike] = world.grimoire;
  world.grimoire = [
    { ...strike!, learnLevel: 1 }, { ...fireball!, learnLevel: 2 }, { ...fireball!, id: 'later', learnLevel: 3 }, { ...fireball!, id: 'by-quest' },
    { ...fireball!, id: 'instinct', type: 'passive', learnLevel: 2 }, { ...fireball!, id: 'enemy-only', playerLearnable: false, learnLevel: 2 },
  ];
  const engine = await createEngine(world, { language: 'zh' });
  const save = engine.getSave()!;
  assert.deepEqual(save.learnedSkills, ['power-strike']);
  assert.equal(engine.startAdventure('road').success, true);
  assert.ok(!defeat(engine, 'slime').message.includes('学会技能'));
  const { message } = defeat(engine, 'goblin');
  assert.match(message, /升级至 2 级.*\n学会技能：Fireball(?!\n学会技能)/);
  assert.deepEqual(save.learnedSkills, ['power-strike', 'fireball']);
  startBattle(engine, 'goblin');
  assert.equal(withRandom(0.5, () => engine.dispatch('battle.skill fireball goblin')).success, true);
});

test('battle items heal the player or damage the enemy and are used up', async () => {
  const { engine, save } = await inAdventure('zh');
  for (const id of ['health-potion', 'battle-bomb']) grantItem(engine.getWorld()!, save, id, 2);
  startBattle(engine, 'goblin');
  save.player.hp = save.battleState!.playerCombatant.hp = 50;
  const healed = withRandom(0.5, () => engine.dispatch('battle.item health-potion'));
  assert.match(healed.message, /你使用了/);
  assert.deepEqual(healed.data!.battleEvents![0], {
    type: 'heal', actorId: 'player', targetId: 'player', actionId: 'health-potion',
    amount: 30, resource: 'hp', text: 'Health Potion恢复了 30 点生命。',
  });
  assert.equal(healed.data!.battleEvents![1]!.type, 'damage');
  assert.equal(quantity(engine, 'health-potion'), 1);

  const { hp } = save.battleState!.enemies[0]!;
  withRandom(0.5, () => engine.dispatch('battle.item battle-bomb goblin'));
  assert.ok(save.battleState!.enemies[0]!.hp < hp);
  assert.equal(quantity(engine, 'battle-bomb'), 1);
});

test('battle.show and the commands agree on what cannot be used, and a refusal uses nothing up', async () => {
  const { engine, save } = await inAdventure();
  for (const id of ['battle-bomb', 'field-tonic', 'sealed-tonic']) grantItem(engine.getWorld()!, save, id, 1);
  assert.equal(grantSkill(engine.getWorld()!, save, 'fireball').success, true);
  startBattle(engine, 'slime');
  save.player.mp = 0;
  const shown = engine.dispatch('battle.show').data as Record<'skills' | 'items', Array<Record<string, unknown>>>;
  const before = structuredClone(save);
  for (const [entries, id, errorCode] of [
    [shown.skills, 'fireball', 'E_RESOURCE_NOT_ENOUGH'], [shown.items, 'field-tonic', 'E_INVALID_STATE'], [shown.items, 'sealed-tonic', 'E_INVALID_STATE'],
  ] as const) {
    const entry = entries.find((candidate) => candidate.id === id);
    assert.deepEqual([entry?.available, entry?.errorCode], [false, errorCode], id);
  }
  for (const [command, errorCode, refusal] of [
    ['battle.skill fireball slime', 'E_RESOURCE_NOT_ENOUGH', { code: 'mpTooLow', need: 15, have: 0 }],
    ['battle.skill fireball ghost', 'E_TARGET_NOT_FOUND', { code: 'targetGone' }],
    ['battle.item battle-bomb ghost', 'E_TARGET_NOT_FOUND', { code: 'targetGone' }],
    ['battle.item sealed-tonic', 'E_INVALID_STATE', { code: 'notUsable' }],
  ] as const) {
    const refused = engine.dispatch(command);
    assert.deepEqual([refused.success, refused.data?.errorCode, refused.refusal], [false, errorCode, refusal], command);
  }
  assert.equal(engine.dispatch('inventory.use battle-bomb').data?.errorCode, 'E_INVALID_STATE');
  assert.deepEqual(save, before);
});

test('fleeing ends the battle, and a failed attempt says so and costs a turn', async () => {
  const { engine, save } = await inAdventure();
  startBattle(engine, 'slime');
  const failed = withRandom(0.9, () => engine.dispatch('battle.flee'));
  assert.equal(failed.success, true);
  assert.match(failed.message, /Failed to flee/);
  assert.ok(save.battleState!.log.includes('Failed to flee!'));
  const fled = withRandom(0.5, () => engine.dispatch('battle.flee'));
  assert.equal(fled.success, true);
  assert.match(fled.message, /fled/);
  assert.equal(save.battleState, null);
});

test('critical hits, dodges, and enemy skills carry explicit event outcomes', async () => {
  const { engine, save } = await inAdventure('zh');
  startBattle(engine, 'goblin');
  const battle = save.battleState!;
  battle.playerCombatant.critRate = 1;
  const critical = withRandom(0.5, () => playerAttack(battle, 'goblin', 'zh'));
  assert.equal(critical.events[0]!.type === 'damage' && critical.events[0]!.critical, true);
  battle.enemies[0]!.hp = 20;
  battle.enemies[0]!.evaRate = 1;
  const dodge = withRandom(0.5, () => playerAttack(battle, 'goblin', 'zh'));
  assert.equal(dodge.events[0]!.type, 'evade');
  assert.equal(battle.enemies[0]!.hp, 20);
  battle.enemies[0]!.abilities = ['enemy-heal'];
  const healed = withRandom(0, () => enemyTurn(battle, [{
    id: 'enemy-heal', name: '恢复', description: '恢复生命', icon: 'heal', type: 'active',
    element: 'neutral', playerLearnable: false,
    action: { target: 'self', conditions: [], effects: [{ type: 'heal', amount: 10 }] },
  }], 'zh'));
  assert.deepEqual(healed.events[0], {
    type: 'heal', actorId: 'goblin', targetId: 'goblin', actionId: 'enemy-heal', resource: 'hp', amount: 10,
    text: 'Goblin使用恢复，恢复 10 点生命。（生命 30/50）',
  });
  battle.enemies[0]!.abilities = ['fireball'];
  const hp = battle.playerCombatant.hp;
  const [burn] = withRandom(0.4, () => enemyTurn(battle, battleWorld().grimoire!, 'zh')).events;
  assert.deepEqual(burn?.type === 'damage' && [burn.actionId, burn.amount], ['fireball', hp - battle.playerCombatant.hp]);
  const [waiting] = withRandom(0.4, () => enemyTurn(battle, battleWorld().grimoire!, 'zh')).events;
  assert.notEqual(waiting?.type === 'damage' && waiting.actionId, 'fireball', 'its skill cools down');
});

test('an equipped weapon raises the attack of the next battle', async () => {
  const { engine, save } = await inAdventure();
  startBattle(engine, 'slime');
  const { attack } = save.battleState!.playerCombatant;
  withRandom(0.5, () => engine.dispatch('battle.flee'));
  grantItem(engine.getWorld()!, save, 'sword', 1);
  assert.equal(engine.dispatch('character.equip sword').success, true);
  startBattle(engine, 'slime');
  assert.equal(save.battleState!.playerCombatant.attack, attack + 4);
});

test('quest kills begin at acceptance, survive reload, and reward once across battle paths', async () => {
  const storage = new MemoryStateStorage();
  let engine = await createEngine(battleWorld(), { storage });
  assert.equal(engine.startAdventure('road').success, true);
  defeat(engine, 'slime');
  let save = engine.getSave()!;
  const kills = () => save.dynamicQuests.enemyDefeats?.['hunt-two']?.slime;
  save.pendingQuestOffers = [{
    id: 'hunt-two', name: 'Hunt two', description: 'Defeat two new slimes.', category: 'side',
    objectives: [{ id: 'hunt', description: 'Defeat two slimes after accepting.' }],
    rewards: [{ type: 'gold', amount: 37 }],
    completionConditions: [{ type: 'enemy_defeated', target: 'slime', count: 2 }],
  }];
  assert.equal(engine.dispatch('quest.offer-accept hunt-two').success, true);
  assert.match(engine.dispatch('quest.active').message, /slime \(0\/2\)/);
  defeat(engine, 'slime');
  assert.equal(kills(), 1);
  assert.deepEqual(save.dynamicQuests.completedQuestIds, []);
  assert.equal(engine.dispatch('battle.attack slime').success, false);

  engine = await createEngine(battleWorld(), { storage });
  save = engine.getSave()!;
  assert.equal(kills(), 1);
  const { gold } = save.player;
  defeat(engine, 'slime');
  assert.deepEqual(save.dynamicQuests.completedQuestIds, ['hunt-two']);
  engine.dispatch('quest.active');
  assert.equal(save.player.gold, gold + 2 + 37);
  defeat(engine, 'slime');
  assert.equal(kills(), 2);
  assert.equal(save.player.gold, gold + 2 + 37 + 2);
});

test('static kill objectives count separately and chained quests exclude the preceding kill', async () => {
  const engine = await createEngine(battleWorld([{
    id: 'hunt', name: 'Hunt', description: 'Hunt twice.', category: 'main', level: 1,
    objectives: [{ id: 'kill', description: 'Kill twice.', type: 'kill', target: 'slime', count: 2 }],
    rewards: [{ type: 'gold', amount: 31 }], nextQuest: 'follow-up',
  }, {
    id: 'follow-up', name: 'Follow up', description: 'One more.', category: 'side', level: 1,
    prerequisites: ['hunt'], objectives: [],
    completionConditions: [{ type: 'enemy_defeated', target: 'slime', count: 1 }],
    rewards: [{ type: 'gold', amount: 41 }],
  }]));
  const save = engine.getSave()!;
  assert.equal(engine.startAdventure('road').success, true);
  assert.deepEqual(save.quests.activeQuests, ['hunt']);
  grantSkill(battleWorld(), save, 'fireball');
  grantItem(battleWorld(), save, 'battle-bomb', 1);
  // Skills and items count like attacks.
  defeat(engine, 'slime', 'skill fireball');
  assert.deepEqual(save.quests.completedQuests, []);
  defeat(engine, 'slime', 'item battle-bomb');
  assert.deepEqual([save.quests.completedQuests, save.quests.activeQuests, save.quests.enemyDefeats?.['follow-up']], [['hunt'], ['follow-up'], {}]);
  defeat(engine, 'slime');
  assert.deepEqual(save.quests.completedQuests, ['hunt', 'follow-up']);
  assert.deepEqual([save.quests.enemyDefeats?.hunt?.slime, save.quests.enemyDefeats?.['follow-up']?.slime], [2, 1]);
});

test('a Return Scroll is no way out of a battle, and nothing is sold away from town', async () => {
  const { engine, save } = await inAdventure();
  save.inventory.push(...['return-scroll', 'health-potion'].map((itemId) => ({ itemId, quantity: 1, name: itemId, description: '', kind: 'consumable' as const })));
  const refused = (command: string) => {
    const before = structuredClone(save);
    assert.equal(engine.dispatch(command).success, false, command);
    assert.deepEqual(engine.getSave(), before);
  };
  refused('explore.sell health-potion');
  startBattle(engine, 'goblin');
  refused('adventure.return');
  refused('explore.sell health-potion');
});
