import { ScreenFSM } from './base.ts';
import type { ActionResult, GameContext } from '../interfaces.ts';
import { buyItem, sellItem, showShop } from './shop.ts';
import { enterAdventureArea } from '../app/adventure/adventure-session.ts';

class ExploreScreenFSM extends ScreenFSM {
  readonly name = 'explore';
  readonly description = 'Inspect the current town and use its shop';
  readonly actions = ['show', 'enter', 'shop', 'buy', 'sell'];
  readonly webRoute = '/explore';

  protected readonly actionMap: Record<string, string> = {
    show: 'handleShow',
    enter: 'handleEnter',
    shop: 'handleShop',
    buy: 'handleBuy',
    sell: 'handleSell',
  };

  handleShow(ctx: GameContext): ActionResult {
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
  }

  handleShop(ctx: GameContext): ActionResult {
    const town = currentTown(ctx);
    return typeof town === 'string' ? failure(town) : showShop(ctx);
  }

  handleEnter(ctx: GameContext, args: string[]): ActionResult {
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
  }

  handleBuy(ctx: GameContext, args: string[]): ActionResult {
    const town = currentTown(ctx);
    return typeof town === 'string' ? failure(town) : buyItem(ctx, args[0], args[1]);
  }

  handleSell(ctx: GameContext, args: string[]): ActionResult {
    const town = currentTown(ctx);
    return typeof town === 'string' ? failure(town) : sellItem(ctx, args[0], args[1]);
  }
}

function currentTown(ctx: GameContext) {
  if (ctx.save.adventure) return 'Town interactions are unavailable during an adventure.';
  const area = ctx.world.areas.find((candidate) => candidate.id === ctx.save.currentAreaId);
  if (!area || area.type !== 'town') return 'The canonical current location is not a town.';
  return area;
}

function failure(message: string): ActionResult {
  return { success: false, message, stateChanged: false };
}

export const exploreScreen = new ExploreScreenFSM();
