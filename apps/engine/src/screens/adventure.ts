import { ScreenFSM } from './base.ts';
import type { ActionResult, GameContext } from '../interfaces.ts';
import { returnFromAdventure } from '../app/adventure/adventure-session.ts';

class AdventureScreenFSM extends ScreenFSM {
  readonly name = 'adventure';
  readonly description = 'Inspect or return from the canonical adventure session';
  readonly actions = ['show', 'return'];
  readonly webRoute = '/adventure';

  protected readonly actionMap: Record<string, string> = {
    show: 'handleShow',
    return: 'handleReturn',
  };

  handleShow(ctx: GameContext): ActionResult {
    const adventure = ctx.save.adventure;
    if (!adventure) {
      return { success: false, message: 'No active adventure.', stateChanged: false };
    }
    const area = ctx.world.areas.find((candidate) => candidate.id === adventure.areaId);
    const lines = [
      `=== Adventure: ${area?.name ?? adventure.areaId} ===`,
      `State: ${adventure.phase}`,
      `Turns: ${adventure.turnCount}`,
    ];
    if (adventure.choices.length > 0) {
      lines.push('', ...adventure.choices.map((choice, index) => `${index + 1}. ${choice}`));
    }
    return { success: true, message: lines.join('\n'), stateChanged: false };
  }

  handleReturn(ctx: GameContext): ActionResult {
    const result = returnFromAdventure(ctx.world, ctx.save);
    if (typeof result === 'string') {
      return { success: false, message: result, stateChanged: false };
    }
    const destination = ctx.world.areas.find((area) => area.id === result.destinationAreaId);
    return {
      success: true,
      message: `Returned to ${destination?.name ?? result.destinationAreaId} with a Return Scroll.`,
      stateChanged: true,
      data: { adventureEnded: true, reason: 'return', destinationAreaId: result.destinationAreaId },
    };
  }
}

export const adventureScreen = new AdventureScreenFSM();
