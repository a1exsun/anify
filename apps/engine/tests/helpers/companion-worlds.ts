import { readFileSync } from 'node:fs';
import type { WorldMetadata } from '../../src/types/world-metadata.ts';

/** A small synthetic published world whose area and NPC IDs repeat across worlds, so any mix-up between saves is visible. */
export function companionWorld(id: string, options: { campaignZero?: boolean } = {}): WorldMetadata {
  const area = { mapX: 0, mapY: 0, icon: '', unlocked: true };
  return {
    world: {
      id, name: `World ${id}`, description: `Synthetic world ${id}.`, version: '1.0.0', type: 'campaign', available: true,
      initialPartyCharacterIds: ['lynn_tale'],
      ...(options.campaignZero ? { campaignZero: { originAreaId: 'origin', areaId: 'wilds', opening: {
        narrative: `The pre-authored opening of ${id}.`, choices: ['Look', 'Listen', 'Wait'],
      } } } : {}),
    },
    areas: [
      { ...area, id: 'town', name: 'Town', type: 'town', dangerLevel: 0, connectedAreas: ['wilds'], shopItemIds: ['potion'] },
      { ...area, id: 'wilds', name: 'Wilds', type: 'adventure', dangerLevel: 1, connectedAreas: options.campaignZero ? ['town', 'origin'] : ['town'] },
      ...(options.campaignZero ? [{ ...area, id: 'origin', name: 'Origin', type: 'town' as const, dangerLevel: 0, connectedAreas: ['wilds'] }] : []),
    ],
    characters: [{
      id: 'lynn_tale', name: 'Lynn', description: 'An NPC of the world.', role: 'companion', baseFavorability: 0,
      attributes: { perception: 10, agility: 10, strength: 10, intelligence: 10, charisma: 10 },
    }],
    starterKit: { enabled: true, grants: [{ itemId: 'potion', quantity: 5 }] },
    equipment: [],
    items: [{ id: 'potion', name: 'Potion', description: 'Restores health.', type: 'consumable', rarity: 'common', icon: '/r2/web/v1/worlds/potion.png', stackable: true, maxStack: 99, price: 1 }],
    quests: [],
    enemies: [],
    grimoire: [],
    outfits: [],
    realms: [],
    regions: [],
  };
}

export function publishedWorld(world: WorldMetadata, revision = 1): [string, string] {
  const locale = { metadata: world, campaigns: [], documents: {} };
  return [`worlds:${world.world.id}:published`, JSON.stringify({ schemaVersion: 1, worldId: world.world.id, revision, locales: { en: locale, zh: locale } })];
}

/** The world of `worlds/`, which a new installation starts with, as Studio publishes it. */
export const exampleWorld = JSON.parse(readFileSync(new URL('../../../../worlds/lantern-bay.json', import.meta.url), 'utf8')) as {
  worldId: string; locales: Record<'en' | 'zh', { metadata: WorldMetadata }>;
};
export const publishedExampleWorld = (): [string, string] => [`worlds:${exampleWorld.worldId}:published`, JSON.stringify({ ...exampleWorld, revision: 1 })];
