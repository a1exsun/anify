import assert from 'node:assert/strict';
import test from 'node:test';

import { enemyTurn, playerAttack } from '../src/combat-engine.ts';
import { GameEngine } from '../src/engine.ts';
import { grantItem, grantSkill } from '../src/app/actions/grants.ts';
import type { DataProvider, StateStorage } from '../src/interfaces.ts';
import type { CoreSaveData } from '../src/types.ts';

class MemoryStateStorage implements StateStorage {
  value: CoreSaveData | null = null;
  load(): CoreSaveData | null {
    return this.value;
  }
  save(data: CoreSaveData): void {
    this.value = JSON.parse(JSON.stringify(data));
  }
}

class BattleTestWorldProvider implements DataProvider {
  async listWorlds(): Promise<string[]> {
    return ['battle-test-world'];
  }

  async loadWorldMeta() {
    return {
      id: 'battle-test-world',
      name: 'Battle Test World',
      description: 'characterization tests for battle system',
      type: 'sandbox' as const,
      available: true,
    };
  }

  async loadWorld() {
    return {
      world: {
        id: 'battle-test-world',
        name: 'Battle Test World',
        description: 'characterization tests for battle system',
        version: '1',
        type: 'sandbox',
        available: true,
      },
      areas: [
        {
          id: 'town',
          name: 'Town',
          type: 'town',
          mapX: 0,
          mapY: 0,
          icon: 'town',
          dangerLevel: 1,
          connectedAreas: ['dungeon'],
          unlocked: true,
        },
        {
          id: 'dungeon',
          name: 'Dungeon',
          type: 'adventure',
          mapX: 1,
          mapY: 1,
          icon: 'dungeon',
          dangerLevel: 5,
          connectedAreas: ['town'],
          unlocked: true,
        },
      ],
      characters: [],
      equipment: [],
      items: [
        {
          id: 'health-potion',
          name: 'Health Potion',
          type: 'consumable',
          rarity: 'common',
          icon: 'potion',
          description: 'Restores 30 HP.',
          stackable: true,
          maxStack: 99,
          useAction: {
            target: 'self',
            conditions: [{ type: 'in_battle' }],
            effects: [{ type: 'heal', amount: 30 }],
          },
        },
        {
          id: 'battle-bomb',
          name: 'Battle Bomb',
          type: 'consumable',
          rarity: 'common',
          icon: 'bomb',
          description: 'Deals 20 damage to an enemy.',
          stackable: true,
          maxStack: 99,
          useAction: {
            target: 'enemy_single',
            conditions: [
              { type: 'in_battle' },
              { type: 'target_required' },
              { type: 'target_alive' },
            ],
            effects: [{ type: 'damage', amount: 20, damageType: 'physical' }],
          },
        },
        {
          id: 'sealed-tonic',
          name: 'Sealed Tonic',
          type: 'consumable',
          rarity: 'common',
          icon: 'sealed',
          description: 'Has no canonical battle action.',
          stackable: true,
          maxStack: 99,
        },
      ],
      quests: [],
      grimoire: [
        {
          id: 'fireball',
          name: 'Fireball',
          description: 'Deals 25 magical damage to a single target.',
          icon: 'fire',
          type: 'active',
          element: 'fire',
          playerLearnable: true,
          action: {
            target: 'enemy_single',
            cooldownTurns: 3,
            conditions: [
              { type: 'in_battle' },
              { type: 'target_required' },
              { type: 'target_alive' },
              { type: 'cooldown_ready' },
              { type: 'resource_enough', resource: 'mp', amount: 15 },
            ],
            effects: [
              { type: 'resource_delta', resource: 'mp', amount: -15 },
              { type: 'damage', amount: 25, damageType: 'magical', includeAttackScaling: false },
            ],
          },
        },
        {
          id: 'power-strike',
          name: 'Power Strike',
          description: 'Deals 30 physical damage to a single target.',
          icon: 'sword',
          type: 'active',
          element: 'neutral',
          playerLearnable: true,
          action: {
            target: 'enemy_single',
            cooldownTurns: 2,
            conditions: [
              { type: 'in_battle' },
              { type: 'target_required' },
              { type: 'target_alive' },
              { type: 'cooldown_ready' },
            ],
            effects: [
              { type: 'damage', amount: 30, damageType: 'physical', includeAttackScaling: true },
            ],
          },
        },
      ],
      enemies: [
        {
          id: 'goblin',
          name: 'Goblin',
          description: 'A weak goblin enemy.',
          level: 3,
          health: 50,
          attributes: {
            strength: 8,
            agility: 5,
            intelligence: 2,
            charisma: 1,
            perception: 3,
          },
          abilities: [],
          behavior: 'aggressive',
          drops: [],
          experience: 10,
          gold: 5,
        },
        {
          id: 'slime',
          name: 'Slime',
          description: 'A weak slime enemy.',
          level: 1,
          health: 20,
          attributes: {
            strength: 3,
            agility: 2,
            intelligence: 1,
            charisma: 1,
            perception: 1,
          },
          abilities: [],
          behavior: 'passive',
          drops: [],
          experience: 5,
          gold: 2,
        },
      ],
    } as any;
  }
}

function startBattle(engine: GameEngine, enemyId: string): void {
  const save = engine.getSave()!;
  const result = engine.applyGmResolution({
    type: 'adventure',
    revision: save.resumeCheckpoint.revision,
    narrative: `${enemyId} attacks the party.`,
    choices: [],
    battle: { enemyId },
  });
  assert.equal(result.success, true, result.message);
  assert.ok(save.battleState, 'battle resolution must create canonical battle state');
}

function withRandom<T>(value: number, callback: () => T): T {
  const original = Math.random;
  Math.random = () => value;
  try {
    return callback();
  } finally {
    Math.random = original;
  }
}

test('battle creation is an atomic GM resolution with strict terminal fields', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'en');
  assert.equal(engine.startAdventure('dungeon').success, true);
  const save = engine.getSave()!;
  const revision = save.resumeCheckpoint.revision;

  const unknownEnemy = engine.applyGmResolution({
    type: 'adventure',
    revision,
    narrative: 'An unknown threat appears.',
    choices: [],
    battle: { enemyId: 'missing-enemy' },
  });
  assert.equal(unknownEnemy.success, false);
  assert.match(unknownEnemy.message, /Enemy "missing-enemy" not found/);
  assert.equal(save.battleState, null);
  assert.equal(save.resumeCheckpoint.revision, revision);

  const mixedTerminal = engine.applyGmResolution({
    type: 'adventure',
    revision,
    narrative: 'A goblin blocks the exit.',
    choices: [],
    battle: { enemyId: 'goblin' },
    adventureEnd: { reason: 'completed', destinationAreaId: 'town' },
  });
  assert.equal(mixedTerminal.success, false);
  assert.match(mixedTerminal.message, /cannot start a battle and end the adventure/);
  assert.equal(save.battleState, null);

  const choicesWithBattle = engine.applyGmResolution({
    type: 'adventure',
    revision,
    narrative: 'A goblin attacks.',
    choices: ['Fight', 'Run', 'Hide'],
    battle: { enemyId: 'goblin' },
  });
  assert.equal(choicesWithBattle.success, false);
  assert.match(choicesWithBattle.message, /zero for battle\/end/);
  assert.equal(save.battleState, null);

  startBattle(engine, 'goblin');
  assert.equal(save.battleState?.enemies[0]?.id, 'goblin');
  assert.equal(save.resumeCheckpoint.stateNode, 'battle.await_action');
  assert.equal(save.resumeCheckpoint.revision, revision + 1);
});

test('player attack reduces enemy HP', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'en');

  engine.startAdventure('dungeon');
  startBattle(engine, 'goblin');

  const save = engine.getSave()!;
  const enemyHpBefore = save.battleState!.enemies[0].hp;

  engine.dispatch('battle.attack goblin');

  const enemyHpAfter = save.battleState!.enemies[0].hp;
  assert.ok(enemyHpAfter < enemyHpBefore, `enemy HP should decrease after attack: ${enemyHpAfter} < ${enemyHpBefore}`);
  assert.equal(save.battleState!.log.filter((entry) => entry.startsWith('You attack ')).length, 1);
});

test('invalid basic attack targets do not consume a turn or trigger a counterattack', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'en');
  engine.startAdventure('dungeon');
  startBattle(engine, 'goblin');
  const before = structuredClone(engine.getSave()!.battleState);
  const result = engine.dispatch('battle.attack missing-enemy');
  assert.equal(result.success, false);
  assert.equal(result.stateChanged, false);
  assert.deepEqual(engine.getSave()!.battleState, before);
});

test('enemy counterattack reduces player HP', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'en');

  engine.startAdventure('dungeon');
  startBattle(engine, 'slime');

  const save = engine.getSave()!;
  const playerHpBefore = save.battleState!.playerCombatant.hp;

  engine.dispatch('battle.attack slime');

  const playerHpAfter = save.battleState ? save.battleState.playerCombatant.hp : playerHpBefore;
  assert.ok(playerHpAfter <= playerHpBefore, `player HP should not increase from counterattack: ${playerHpAfter} <= ${playerHpBefore}`);
});

test('player can defeat enemy and receive rewards', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'en');

  engine.startAdventure('dungeon');
  startBattle(engine, 'slime');

  const save = engine.getSave()!;
  const goldBefore = save.player.gold;
  const expBefore = save.player.exp;

  let victory = false;
  for (let i = 0; i < 20 && !victory; i++) {
    const result = engine.dispatch('battle.attack slime');
    if (result.message.includes('Victory')) victory = true;
  }

  assert.equal(victory, true, 'should achieve victory after repeated attacks');
  assert.equal(save.battleState, null, 'battle should end after victory');
  assert.ok(save.player.gold > goldBefore, 'gold should increase after victory');
  assert.ok(save.player.exp > expBefore, 'exp should increase after victory');
  assert.deepEqual(
    save.narrative.adventureProgress.dungeon?.defeatedEnemies,
    ['slime'],
    'victory should record the defeated enemy in current adventure progress',
  );
});

test('death settles the adventure and returns to its origin town', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'en');

  engine.startAdventure('dungeon');
  startBattle(engine, 'goblin');

  const save = engine.getSave()!;
  save.battleState!.playerCombatant.hp = 1;
  save.player.hp = 1;

  const result = engine.dispatch('battle.attack goblin');

  assert.equal(result.success, true);
  assert.match(result.message, /You died\.\.\./);
  assert.doesNotMatch(result.message, /你死亡了/);
  assert.equal((result.data as Record<string, unknown>)?.defeat, true);
  assert.equal(save.battleState, null, 'battle should end after defeat');
  assert.equal(save.currentAreaId, 'town', 'should return to town after defeat');
});

test('skill usage deals damage to enemy', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'en');

  assert.equal(grantSkill(engine.getWorld()!, engine.getSave()!, 'power-strike').success, true);
  engine.startAdventure('dungeon');
  startBattle(engine, 'goblin');

  const save = engine.getSave()!;
  const enemyHpBefore = save.battleState!.enemies[0].hp;

  const result = engine.dispatch('battle.skill power-strike goblin');

  assert.equal(result.success, true);
  const enemyHpAfter = save.battleState!.enemies[0].hp;
  assert.ok(enemyHpAfter < enemyHpBefore, `enemy HP should decrease after skill: ${enemyHpAfter} < ${enemyHpBefore}`);
});

test('skill cooldown is set after use', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'en');

  assert.equal(grantSkill(engine.getWorld()!, engine.getSave()!, 'power-strike').success, true);
  engine.startAdventure('dungeon');
  startBattle(engine, 'goblin');

  const save = engine.getSave()!;

  engine.dispatch('battle.skill power-strike goblin');

  const cooldownKey = 'power-strike';
  assert.ok(
    save.battleState!.skillCooldowns[cooldownKey] !== undefined,
    `cooldown should be set for ${cooldownKey} after skill use`,
  );
});

test('battle continues after skill with enemy turn', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'en');

  assert.equal(grantSkill(engine.getWorld()!, engine.getSave()!, 'power-strike').success, true);
  engine.startAdventure('dungeon');
  startBattle(engine, 'goblin');

  const save = engine.getSave()!;

  engine.dispatch('battle.skill power-strike goblin');

  assert.ok(save.battleState, 'battle should continue after skill');
});

test('grantSkill rejects abilities absent from the world grimoire', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'en');

  const result = grantSkill(engine.getWorld()!, engine.getSave()!, 'shadow-bloom');
  assert.equal(result.success, false);
  assert.match(result.failureReason ?? '', /not found in world grimoire/);
  assert.deepEqual(engine.getSave()!.learnedSkills, []);
});

test('grantSkill is idempotent for an already learned canonical ability', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'en');

  const first = grantSkill(engine.getWorld()!, engine.getSave()!, 'power-strike');
  const repeated = grantSkill(engine.getWorld()!, engine.getSave()!, 'power-strike');

  assert.equal(first.stateChanged, true);
  assert.equal(repeated.success, true);
  assert.equal(repeated.stateChanged, false);
  assert.deepEqual(engine.getSave()!.learnedSkills, ['power-strike']);
});

test('item usage heals player in battle', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'en');

  assert.equal(grantItem(engine.getWorld()!, engine.getSave()!, 'health-potion', 3).success, true);
  engine.startAdventure('dungeon');
  startBattle(engine, 'slime');

  const save = engine.getSave()!;
  save.battleState!.playerCombatant.hp = 50;
  const hpBefore = save.battleState!.playerCombatant.hp;

  engine.dispatch('battle.item health-potion');

  const hpAfter = save.battleState!.playerCombatant.hp;
  assert.ok(hpAfter > hpBefore, `HP should increase after healing item: ${hpAfter} > ${hpBefore}`);
  const potionEntry = save.inventory.find((e) => e.itemId === 'health-potion');
  assert.equal(potionEntry?.quantity, 2, 'health potion quantity should decrease');
});

test('item usage deals damage to enemy', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'en');

  assert.equal(grantItem(engine.getWorld()!, engine.getSave()!, 'battle-bomb', 2).success, true);
  engine.startAdventure('dungeon');
  startBattle(engine, 'goblin');

  const save = engine.getSave()!;
  const enemyHpBefore = save.battleState!.enemies[0].hp;

  engine.dispatch('battle.item battle-bomb goblin');

  const enemyHpAfter = save.battleState!.enemies[0].hp;
  assert.ok(enemyHpAfter < enemyHpBefore, `enemy HP should decrease after bomb: ${enemyHpAfter} < ${enemyHpBefore}`);
  const bombEntry = save.inventory.find((e) => e.itemId === 'battle-bomb');
  assert.equal(bombEntry?.quantity, 1, 'battle bomb quantity should decrease');
});

test('battle rejects consumables without a canonical action without consuming them', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'en');

  assert.equal(grantItem(engine.getWorld()!, engine.getSave()!, 'sealed-tonic', 1).success, true);
  engine.startAdventure('dungeon');
  startBattle(engine, 'goblin');

  const save = engine.getSave()!;
  const show = engine.dispatch('battle.show');
  const item = (show.data?.items as Array<Record<string, unknown>>)
    .find((entry) => entry.id === 'sealed-tonic');
  const use = engine.dispatch('battle.item sealed-tonic');

  assert.equal(item?.available, false);
  assert.equal(item?.errorCode, 'E_INVALID_STATE');
  assert.equal(use.success, false);
  assert.equal(use.stateChanged, false);
  assert.equal(use.data?.errorCode, 'E_INVALID_STATE');
  assert.deepEqual(use.refusal, { code: 'notUsable' });
  assert.equal(save.inventory.find((entry) => entry.itemId === 'sealed-tonic')?.quantity, 1);
});

test('successful flee clears the active battle', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'en');

  engine.startAdventure('dungeon');
  startBattle(engine, 'slime');

  const result = withRandom(0.5, () => engine.dispatch('battle.flee'));

  assert.equal(result.success, true);
  assert.match(result.message, /fled/);
  assert.equal(engine.getSave()!.battleState, null, 'battle should end on successful flee');
});

test('flee failure continues battle with enemy turn', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'en');

  engine.startAdventure('dungeon');
  startBattle(engine, 'slime');

  const result = withRandom(0.9, () => engine.dispatch('battle.flee'));

  assert.equal(result.success, true);
  assert.match(result.message, /Failed to flee/);
  assert.ok(engine.getSave()!.battleState, 'battle should continue after failed flee');
  assert.ok(engine.getSave()!.battleState!.log.includes('Failed to flee!'));
});

test('victory is declared when all enemies defeated', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'en');

  engine.startAdventure('dungeon');
  startBattle(engine, 'slime');

  let victory = false;
  for (let i = 0; i < 20 && !victory; i++) {
    const result = engine.dispatch('battle.attack slime');
    if (result.message.includes('Victory')) victory = true;
  }

  assert.equal(victory, true, 'victory should be declared when enemy HP reaches 0');
  assert.equal(engine.getSave()!.battleState, null, 'battle should end after victory');
});

test('HP synchronized between battle state and save', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'en');

  engine.startAdventure('dungeon');
  startBattle(engine, 'goblin');

  const save = engine.getSave()!;

  engine.dispatch('battle.attack goblin');

  if (save.battleState) {
    assert.equal(save.player.hp, save.battleState.playerCombatant.hp, 'player HP should be synchronized');
  }
});

test('defeat occurs when player HP reaches 0', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'en');

  engine.startAdventure('dungeon');
  startBattle(engine, 'goblin');

  const save = engine.getSave()!;
  save.battleState!.playerCombatant.hp = 1;
  save.player.hp = 1;

  const result = engine.dispatch('battle.attack goblin');

  assert.equal(result.success, true);
  assert.ok(
    (result.data as Record<string, unknown>)?.defeat === true || save.battleState === null,
    'should result in defeat when player HP reaches 0',
  );
});

test('turn counter increments after full round', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'en');

  engine.startAdventure('dungeon');
  startBattle(engine, 'slime');

  const save = engine.getSave()!;
  const turnBefore = save.battleState!.turn;

  engine.dispatch('battle.attack slime');

  if (save.battleState) {
    assert.ok(save.battleState.turn > turnBefore, 'turn counter should increment after round');
  }
});

test('battle.show returns current battle status', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'en');

  engine.startAdventure('dungeon');
  startBattle(engine, 'goblin');

  const show = engine.dispatch('battle.show');

  assert.equal(show.success, true);
  assert.ok((show.data as Record<string, unknown>)?.skills !== undefined, 'show should include skills');
  assert.ok((show.data as Record<string, unknown>)?.items !== undefined, 'show should include items');
});


test('battle events identify actors and damage without depending on localized prose', async () => {
  for (const language of ['en', 'zh'] as const) {
    const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
    await engine.loadWorld('battle-test-world', language);
    engine.startAdventure('dungeon');
    startBattle(engine, 'goblin');
    const battle = engine.getSave()!.battleState!;
    assert.equal(battle.playerCombatant.name, language === 'zh' ? '玩家' : 'Player');
    const enemyBefore = battle.enemies[0].hp;
    const playerBefore = battle.playerCombatant.hp;
    const result = withRandom(0.5, () => engine.dispatch('battle.attack goblin'));
    assert.equal(result.success, true);
    const events = result.data!.battleEvents!;
    assert.equal(events.length, 2);
    assert.deepEqual(events.map(event => [event.actorId,event.targetId,event.type]), [
      ['player','goblin','damage'], ['goblin','player','damage'],
    ]);
    assert.equal(events[0].type === 'damage' && events[0].amount, enemyBefore - engine.getSave()!.battleState!.enemies[0].hp);
    assert.equal(events[1].type === 'damage' && events[1].amount, playerBefore - engine.getSave()!.battleState!.playerCombatant.hp);
    assert.match(events[1].text, language === 'zh' ? /攻击你，造成/ : /attacks you for/);
  }
});

test('battle potion response includes healing and enemy damage events in order', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'zh');
  engine.startAdventure('dungeon');
  startBattle(engine, 'goblin');
  const save = engine.getSave()!;
  save.player.hp = save.battleState!.playerCombatant.hp = 50;
  save.inventory.push({itemId:'health-potion',quantity:1});
  const result = withRandom(0.5, () => engine.dispatch('battle.item health-potion'));
  assert.equal(result.success, true);
  assert.equal(result.data!.battleEvents![0].type, 'heal');
  assert.deepEqual(result.data!.battleEvents![0], {
    type:'heal', actorId:'player', targetId:'player', actionId:'health-potion',
    amount:30, resource:'hp', text:'Health Potion恢复了 30 点生命。',
  });
  assert.equal(result.data!.battleEvents![1].type, 'damage');
  assert.match(result.message, /你使用了/);
});

test('victory retains the final event after clearing persistent battle state', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'zh');
  engine.startAdventure('dungeon');
  startBattle(engine, 'goblin');
  engine.getSave()!.battleState!.enemies[0].hp = 1;
  const result = withRandom(0.5, () => engine.dispatch('battle.attack goblin'));
  assert.equal(engine.getSave()!.battleState, null);
  assert.equal(result.data!.battleEvents!.length, 1);
  assert.equal(result.data!.battleEvents![0].targetId, 'goblin');
  assert.match(result.message, /战斗胜利/);
});


test('critical hits, dodges, and enemy healing carry explicit event outcomes', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'zh');
  engine.startAdventure('dungeon');
  startBattle(engine, 'goblin');
  const battle = engine.getSave()!.battleState!;
  battle.playerCombatant.critRate = 1;
  const critical = withRandom(0.5, () => playerAttack(battle, 'goblin', 'zh'));
  assert.equal(critical.events[0].type === 'damage' && critical.events[0].critical, true);
  battle.enemies[0].hp = 20;
  battle.enemies[0].evaRate = 1;
  const dodge = withRandom(0.5, () => playerAttack(battle, 'goblin', 'zh'));
  assert.equal(dodge.events[0].type, 'evade');
  assert.equal(battle.enemies[0].hp, 20);
  battle.enemies[0].abilities = ['enemy-heal'];
  const healed = withRandom(0, () => enemyTurn(battle, [{
    id:'enemy-heal', name:'恢复', description:'恢复生命', icon:'heal', type:'active',
    element:'neutral', playerLearnable:false,
    action:{target:'self', conditions:[], effects:[{type:'heal', amount:10}]},
  }], 'zh'));
  assert.deepEqual(healed.events[0], {
    type:'heal',actorId:'goblin',targetId:'goblin',actionId:'enemy-heal',resource:'hp',amount:10,
    text:'Goblin使用恢复，恢复 10 点生命。（生命 30/50）',
  });
});


test('quest kills begin at acceptance, survive reload, and reward once across battle paths', async () => {
  const storage = new MemoryStateStorage();
  const provider = new BattleTestWorldProvider();
  let engine = new GameEngine(provider, storage);
  await engine.loadWorld('battle-test-world', 'en');
  assert.equal(engine.startAdventure('dungeon').success, true);
  const defeat = () => {
    startBattle(engine, 'slime');
    engine.getSave()!.battleState!.enemies[0]!.hp = 1;
    const result = withRandom(0.5, () => engine.dispatch('battle.attack slime'));
    assert.equal(result.success, true, result.message);
  };
  defeat();
  let save = engine.getSave()!;
  save.pendingQuestOffers = [{
    id: 'hunt-two', name: 'Hunt two', description: 'Defeat two new slimes.', category: 'side',
    objectives: [{ id: 'hunt', description: 'Defeat two slimes after accepting.' }],
    rewards: [{ type: 'gold', amount: 37 }],
    completionConditions: [{ type: 'enemy_defeated', target: 'slime', count: 2 }],
  }];
  assert.equal(engine.dispatch('quest.offer-accept hunt-two').success, true);
  assert.deepEqual(save.dynamicQuests.enemyDefeats?.['hunt-two'], {});
  assert.match(engine.dispatch('quest.active').message, /slime \(0\/2\)/);
  defeat();
  assert.equal(save.dynamicQuests.enemyDefeats?.['hunt-two']?.slime, 1);
  assert.deepEqual(save.dynamicQuests.completedQuestIds, []);
  assert.equal(engine.dispatch('battle.attack slime').success, false);
  engine = new GameEngine(provider, storage);
  await engine.loadWorld('battle-test-world', 'en');
  save = engine.getSave()!;
  assert.equal(save.dynamicQuests.enemyDefeats?.['hunt-two']?.slime, 1);
  const beforeGold = save.player.gold;
  defeat();
  assert.equal(save.dynamicQuests.enemyDefeats?.['hunt-two']?.slime, 2);
  assert.deepEqual(save.dynamicQuests.completedQuestIds, ['hunt-two']);
  assert.ok(save.player.gold >= beforeGold + 37);
  const rewardedGold = save.player.gold;
  engine.dispatch('quest.active');
  assert.equal(save.player.gold, rewardedGold);
  defeat();
  assert.equal(save.dynamicQuests.enemyDefeats?.['hunt-two']?.slime, 2);
  assert.ok(save.player.gold < rewardedGold + 37);
});


test('static kill objectives count separately and chained quests exclude the preceding kill', async () => {
  const engine = new GameEngine(new BattleTestWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-test-world', 'en');
  const world = engine.getWorld()!;
  world.quests = [{
    id: 'hunt', name: 'Hunt', description: 'Hunt twice.', category: 'main', level: 1,
    objectives: [{ id: 'kill', description: 'Kill twice.', type: 'kill', target: 'slime', count: 2 }],
    rewards: [{ type: 'gold', amount: 31 }], nextQuest: 'follow-up',
  }, {
    id: 'follow-up', name: 'Follow up', description: 'One more.', category: 'side', level: 1,
    prerequisites: ['hunt'], objectives: [],
    completionConditions: [{ type: 'enemy_defeated', target: 'slime', count: 1 }],
    rewards: [{ type: 'gold', amount: 41 }],
  }];
  engine.dispatch('quest.active');
  const save = engine.getSave()!;
  assert.equal(engine.startAdventure('dungeon').success, true);
  assert.deepEqual(save.quests.activeQuests, ['hunt']);
  const kill = () => {
    startBattle(engine, 'slime');
    save.battleState!.enemies[0]!.hp = 1;
    assert.equal(withRandom(0.5, () => engine.dispatch('battle.attack slime')).success, true);
  };
  kill();
  assert.deepEqual(save.quests.completedQuests, []);
  assert.equal(save.quests.enemyDefeats?.hunt?.slime, 1);
  kill();
  assert.deepEqual(save.quests.completedQuests, ['hunt']);
  assert.deepEqual(save.quests.activeQuests, ['follow-up']);
  assert.deepEqual(save.quests.enemyDefeats?.['follow-up'], {});
  kill();
  assert.deepEqual(save.quests.completedQuests, ['hunt', 'follow-up']);
  assert.equal(save.quests.enemyDefeats?.hunt?.slime, 2);
  assert.equal(save.quests.enemyDefeats?.['follow-up']?.slime, 1);
});

test('a save that holds a retired state node loads and its next command writes a current one', async () => {
  for (const retired of ['battle.resolving', 'adventure.resolving', 'error_recovery']) {
    const storage = new MemoryStateStorage();
    const provider = new BattleTestWorldProvider();
    let engine = new GameEngine(provider, storage);
    await engine.loadWorld('battle-test-world', 'en');
    assert.equal(engine.startAdventure('dungeon').success, true);
    startBattle(engine, 'slime');
    storage.value!.resumeCheckpoint.stateNode = retired as never;
    engine = new GameEngine(provider, storage);
    assert.equal((await engine.loadWorld('battle-test-world', 'en')).success, true);
    engine.getSave()!.battleState!.enemies[0]!.hp = 1;
    const won = withRandom(0.5, () => engine.dispatch('battle.attack slime'));
    assert.equal(won.success, true, won.message);
    assert.equal(engine.getSave()!.resumeCheckpoint.stateNode, 'adventure.await_choice');
    engine.getSave()!.resumeCheckpoint.stateNode = retired as never;
    const told = engine.applyGmResolution({
      type: 'adventure', revision: engine.getSave()!.resumeCheckpoint.revision, narrative: 'The road goes on.', choices: ['A', 'B', 'C'],
    });
    assert.equal(told.success, true, told.message);
    assert.equal(engine.getSave()!.resumeCheckpoint.stateNode, 'adventure.await_choice');
  }
});
