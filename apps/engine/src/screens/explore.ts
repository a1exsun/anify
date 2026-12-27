import type { Screen } from './base.ts';
import type { ActionResult, GameContext, PlayerCommandResult } from '../interfaces.ts';
import { buyItem, sellItem, showShop } from './shop.ts';
import { enterAdventureArea } from '../app/adventure/adventure-session.ts';

export const exploreScreen: Screen = {
  show(ctx) {
    const town = currentTown(ctx);
    if (typeof town === 'string') return failure(town);
    const adventures = town.connectedAreas
      .map((areaId) => ctx.world.areas.find((area) => area.id === areaId))
      .filter((area) => area?.type === 'adventure' && area.unlocked);
    const lines = [`=== ${town.name} ===`, '', 'Interactions:', '  shop: Browse the town shop'];
    for (const area of adventures) {
      lines.push(`  ${area!.id}: Start adventure — ${area!.name}`);
    }
    return { success: true, message: lines.join('\n'), stateChanged: false };
  },
  enter(ctx, args) {
    const areaId = args[0]?.trim();
    if (!areaId) return failure('Adventure area id is required.');
    const entered = enterAdventureArea(ctx, areaId);
    return entered.success
      ? {
        success: true,
        message: `Entered adventure area ${entered.areaId} from ${entered.originTownAreaId}.`,
        stateChanged: true,
      }
      : failure(entered.message);
  },
  shop(ctx) {
    const town = currentTown(ctx);
    return typeof town === 'string' ? failure(town) : showShop(ctx);
  },
  buy(ctx, args): PlayerCommandResult {
    const town = currentTown(ctx);
    return typeof town === 'string' ? { success: false, refusal: { code: 'notForSale' }, message: town, stateChanged: false } : buyItem(ctx, args[0], args[1]);
  },
  sell(ctx, args) {
    const town = currentTown(ctx);
    return typeof town === 'string' ? failure(town) : sellItem(ctx, args[0], args[1]);
  },
};

function currentTown(ctx: GameContext) {
  if (ctx.save.adventure) return 'Town interactions are unavailable during an adventure.';
  const area = ctx.world.areas.find((candidate) => candidate.id === ctx.save.currentAreaId);
  if (!area || area.type !== 'town') return 'The canonical current location is not a town.';
  return area;
}

function failure(message: string): ActionResult {
  return { success: false, message, stateChanged: false };
}
