import type { Screen } from './base.ts';
import { returnFromAdventure } from '../app/adventure/adventure-session.ts';

export const adventureScreen: Screen = {
  show(ctx) {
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
  },
  return(ctx) {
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
  },
};
