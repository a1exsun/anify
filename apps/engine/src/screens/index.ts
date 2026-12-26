import type { Screen } from './base.ts';
import { mapScreen } from './map.ts';
import { exploreScreen } from './explore.ts';
import { characterScreen } from './character.ts';
import { inventoryScreen } from './inventory.ts';
import { questScreen } from './quest.ts';
import { battleScreen } from './battle.ts';
import { adventureScreen } from './adventure.ts';

export const screens: Record<string, Screen> = {
  map: mapScreen,
  explore: exploreScreen,
  character: characterScreen,
  inventory: inventoryScreen,
  quest: questScreen,
  battle: battleScreen,
  adventure: adventureScreen,
};
