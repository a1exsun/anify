import type { WorldMetadata } from '@anify/module-contract';
import { characterKey, worldKey } from '@anify/module-contract/trial';
import type { PublishedCharacter } from '@anify/module-contract/character';

/** A small synthetic published world whose area and NPC IDs repeat across worlds, so any mix-up between saves is visible. */
export function companionWorld(id: string, options: { prologue?: boolean } = {}): WorldMetadata {
  const area = { mapX: 0, mapY: 0, icon: '', unlocked: true };
  return {
    author: `Author of ${id}`,
    world: {
      id, name: `World ${id}`, description: `Synthetic world ${id}.`, version: '1.0.0', type: 'campaign', available: true,
      initialPartyCharacterIds: ['lynn_tale'],
      ...(options.prologue ? { prologue: {
        originAreaId: 'origin', areaId: 'wilds', guide: `The guide of ${id}.`,
        opening: { narrative: `The pre-authored opening of ${id}.`, choices: ['Look', 'Listen', 'Wait'] },
        steps: [
          { story: 'A door.', effects: { picture: '/r2/intro/immersive-1.png' } },
          { story: 'A film.', effects: { memory: { kind: 'video', asset: '/r2/intro/gen-1.mp4' } } },
          { story: 'A picture.', effects: { memory: { kind: 'image', asset: '/r2/intro/gen-1.png' } } },
          { story: 'The end.', effects: { end: true } },
        ],
      } } : {}),
    },
    areas: [
      { ...area, id: 'town', name: 'Town', type: 'town', dangerLevel: 0, connectedAreas: ['wilds'], shopItemIds: ['potion'] },
      { ...area, id: 'wilds', name: 'Wilds', type: 'adventure', dangerLevel: 1, connectedAreas: options.prologue ? ['town', 'origin'] : ['town'] },
      ...(options.prologue ? [{ ...area, id: 'origin', name: 'Origin', type: 'town' as const, dangerLevel: 0, connectedAreas: ['wilds'] }] : []),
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

export function publishedWorld({ campaigns = [], author, ...metadata }: WorldMetadata, revision = 1): [string, string] {
  const locale = { metadata, campaigns, documents: {} };
  const { id } = metadata.world;
  return [worldKey(id), JSON.stringify({ schemaVersion: 1, worldId: id, author, revision, locales: { en: locale, zh: locale } })];
}

export function publishedCharacter(id: string, changes: Partial<PublishedCharacter> = {}): [string, string] {
  const both = (en: string, zh: string) => ({ en, zh });
  const character: PublishedCharacter = {
    schemaVersion: 1, id, author: 'Test author', age: 27, name: both('Ada Reed', '艾达'), title: both('Ferry pilot', '渡船人'),
    description: both('Steers the last ferry.', '驾着最后一班渡船。'), greeting: both('Get in.', '上船吧。'), persona: 'You are calm and speak little.',
    portrait: null, model: null, face: null, figure: null, ...changes,
  };
  return [characterKey(id), JSON.stringify(character)];
}
