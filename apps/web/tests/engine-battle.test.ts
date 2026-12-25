import assert from 'node:assert/strict';
import test from 'node:test';

import type { ActionResult } from '../src/types/engine.ts';
import type { WorldMetadata } from '../src/types/world-metadata.ts';
import {
  deriveBattleFeedback,
  parseBattleShowData,
  shouldDisableBattleActionGrid,
} from '../src/lib/engine-battle.ts';

function createWorld(): WorldMetadata {
  return {
    defaultAreaId: 'fog-bridge',
    characterAffection: {},
    world: {
      id: 'engine-world',
      name: 'Engine World',
      description: 'Battle engine test world',
      version: '1.0.0',
      type: 'sandbox',
      available: true,
    },
    areas: [
      {
        id: 'fog-bridge',
        name: 'Fog Bridge',
        type: 'adventure',
        mapX: 0,
        mapY: 0,
        icon: '⚔️',
        dangerLevel: 2,
        connectedAreas: [],
        unlocked: true,
      },
    ],
    characters: [],
    equipment: [],
    items: [
      {
        id: 'battle-tonic',
        name: 'Battle Tonic',
        type: 'consumable',
        rarity: 'common',
        icon: '🧪',
        description: 'Recover HP.',
        stackable: true,
        maxStack: 99,
        price: 2,
        useAction: {
          target: 'none',
          conditions: [{ type: 'in_battle' }],
          effects: [{ type: 'heal', amount: 20 }],
        },
      },
    ],
    quests: [],
    scenes: {},
    enemies: [
      {
        id: 'forest-wisp',
        name: 'Forest Wisp',
        description: 'A drifting spirit.',
        level: 3,
        health: 55,
        attributes: {
          strength: 7,
          agility: 6,
          intelligence: 4,
          perception: 5,
          charisma: 1,
        },
        abilities: [],
        drops: [],
        experience: 7,
        gold: 4,
      },
    ],
    grimoire: [
      {
        id: 'ember-wave',
        name: 'Ember Wave',
        description: 'Hit all enemies.',
        icon: '🔥',
        type: 'active',
        element: 'fire',
        playerLearnable: true,
        action: {
          target: 'enemy_all',
          conditions: [{ type: 'in_battle' }],
          effects: [{ type: 'damage', amount: 18, damageType: 'magical' }],
        },
      },
    ],
  };
}

test('parseBattleShowData maps engine options to battle UI lists', () => {
  const world = createWorld();
  const result: ActionResult = {
    success: true,
    message: 'Battle options',
    stateChanged: false,
    data: {
      skills: [
        {
          id: 'ember-wave',
          name: 'Forged Skill Name',
          target: 'enemy_all',
          available: true,
          errorCode: null,
          failureReason: null,
        },
      ],
      items: [
        {
          id: 'battle-tonic',
          name: 'Forged Item Name',
          target: 'none',
          available: true,
          errorCode: null,
          failureReason: null,
          quantity: 2,
        },
      ],
    },
  };

  const parsed = parseBattleShowData(result, world);

  assert.equal(parsed.skills[0]?.icon, '🔥');
  assert.equal(parsed.skills[0]?.name, 'Ember Wave');
  assert.equal(parsed.skills[0]?.target, 'enemy_all');
  assert.equal(parsed.items[0]?.icon, '🧪');
  assert.equal(parsed.items[0]?.name, 'Battle Tonic');
  assert.equal(parsed.items[0]?.quantity, 2);
  assert.equal(parsed.skillOptions['ember-wave']?.available, true);
});

test('parseBattleShowData drops skill options without canonical grimoire actions', () => {
  const world = createWorld();

  const result: ActionResult = {
    success: true,
    message: 'Battle options',
    stateChanged: false,
    data: {
      skills: [
        {
          id: 'ember-wave',
          name: 'Ember Wave',
          target: 'enemy_all',
          available: true,
          errorCode: null,
          failureReason: null,
        },
        {
          id: 'moonlight-dance',
          name: 'Moonlight Dance',
          target: 'none',
          available: true,
          errorCode: null,
          failureReason: null,
        },
      ],
      items: [],
    },
  };

  const parsed = parseBattleShowData(result, world);

  assert.deepEqual(parsed.skills.map((skill) => skill.id), ['ember-wave']);
  assert.equal(parsed.skillOptions['ember-wave']?.available, true);
  assert.equal(parsed.skillOptions['moonlight-dance'], undefined);
});

test('shouldDisableBattleActionGrid keeps actions enabled while refreshing cached options', () => {
  assert.equal(
    shouldDisableBattleActionGrid({
      phase: 'active',
      enemyResponseDelayActive: false,
      requestPending: false,
      optionsLoading: true,
      hasCachedOptions: true,
    }),
    false,
  );
});

test('shouldDisableBattleActionGrid blocks actions during initial option load without cached options', () => {
  assert.equal(
    shouldDisableBattleActionGrid({
      phase: 'active',
      enemyResponseDelayActive: false,
      requestPending: false,
      optionsLoading: true,
      hasCachedOptions: false,
    }),
    true,
  );
});

test('battle feedback uses actor IDs and structured damage independently of prose', () => {
  const feedback = deriveBattleFeedback([
    {type:'damage',actorId:'player',targetId:'wolf',actionId:'attack',amount:10,critical:false,text:'wolf attacks you for 999 damage'},
    {type:'damage',actorId:'wolf',targetId:'player',actionId:'attack',amount:3,critical:false,text:'狼攻击你。'},
    {type:'damage',actorId:'wisp',targetId:'player',actionId:'spark',amount:4,critical:true,text:'Totally different localized wording'},
  ], ['wolf','wisp'], 'player');
  assert.equal(feedback.partyDamageAmount, 7);
  assert.equal(feedback.enemyActionLine, 'Totally different localized wording');
});

test('healing and evasion never produce damage flashes', () => {
  const feedback = deriveBattleFeedback([
    {type:'heal',actorId:'wolf',targetId:'wolf',actionId:'heal',amount:9,resource:'hp',text:'恢复了生命'},
    {type:'evade',actorId:'wolf',targetId:'player',actionId:'attack',text:'你闪避了攻击'},
  ], ['wolf'], 'player');
  assert.equal(feedback.partyDamageAmount, null);
  assert.equal(feedback.enemyDialogueLine, '你闪避了攻击');
  assert.equal(deriveBattleFeedback([], ['wolf'], 'player').enemyDialogueLine, null);
});
