import assert from 'node:assert/strict';
import test from 'node:test';

import { GameEngine } from '../../src/engine.ts';
import type { DataProvider, StateStorage } from '../../src/interfaces.ts';
import type { CoreSaveData } from '../../src/types.ts';

class MemoryStateStorage implements StateStorage {
  value: CoreSaveData | null = null;
  load(): CoreSaveData | null {
    return this.value;
  }
  save(data: CoreSaveData): void {
    this.value = JSON.parse(JSON.stringify(data));
  }
}

class BattleWorldProvider implements DataProvider {
  async listWorlds(): Promise<string[]> {
    return ['battle-world'];
  }

  async loadWorldMeta() {
    return {
      id: 'battle-world',
      name: 'Battle World',
      description: 'death settlement test world',
      type: 'sandbox' as const,
      available: true,
    };
  }

  async loadWorld() {
    return {
      world: {
        id: 'battle-world',
        name: 'Battle World',
        description: 'death settlement test world',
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
          connectedAreas: ['forest'],
          unlocked: true,
        },
        {
          id: 'forest',
          name: 'Forest',
          type: 'adventure',
          mapX: 1,
          mapY: 1,
          icon: 'forest',
          dangerLevel: 5,
          connectedAreas: ['town'],
          unlocked: true,
        },
      ],
      characters: [],
      equipment: [],
      items: [],
      quests: [],
      scenes: {},
      enemies: [
        {
          id: 'wolf',
          name: 'Dire Wolf',
          level: 10,
          health: 999,
          attributes: {
            strength: 200,
            agility: 10,
            intelligence: 1,
            charisma: 1,
            perception: 1,
          },
          abilities: [],
          behavior: 'aggressive',
          drops: [],
          goldReward: 1,
          expReward: 1,
        },
      ],
      grimoire: [],
    } as any;
  }
}

test('death clears the adventure and returns to the origin town', async () => {
  const engine = new GameEngine(new BattleWorldProvider(), new MemoryStateStorage());
  await engine.loadWorld('battle-world', 'en');

  const enter = engine.startAdventure('forest');
  assert.equal(enter.success, true);
  assert.equal(engine.getSave()?.adventure?.returnTownAreaId, 'town');

  const start = engine.applyGmResolution({
    type: 'adventure',
    revision: engine.getSave()!.resumeCheckpoint.revision,
    narrative: 'A wolf lunges from the trees.',
    choices: [],
    battle: { enemyId: 'wolf' },
  });
  assert.equal(start.success, true);

  const save = engine.getSave()!;
  assert.ok(save.battleState);
  save.battleState.playerCombatant.hp = 1;
  save.player.hp = 1;

  const outcome = engine.dispatch('battle.attack wolf');
  assert.equal(outcome.success, true);
  assert.equal((outcome.data as Record<string, unknown>)?.defeat, true);
  assert.equal((outcome.data as Record<string, unknown>)?.autoResolved, true);
  assert.equal((outcome.data as Record<string, unknown>)?.returnAreaId, 'town');

  assert.equal(save.battleState, null);
  assert.equal(save.adventure, null);
  assert.equal(save.currentAreaId, 'town');
  assert.ok(save.player.hp > 0);
});
