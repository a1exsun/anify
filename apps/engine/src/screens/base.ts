// src/screens/base.ts — Screen interface and FSM base class

import type { ActionResult, GameContext } from '../interfaces.ts';

export interface Screen {
  name: string;
  description: string;
  actions: string[];
  helpActions?: string[];
  webRoute?: string;
  execute(ctx: GameContext, action: string, args: string[]): ActionResult;
}

function buildUnknownActionResult(screenName: string, action: string): ActionResult {
  return { success: false, message: `Unknown ${screenName} action: ${action}`, stateChanged: false };
}

type ActionHandler = (ctx: GameContext, args: string[]) => ActionResult;

export abstract class ScreenFSM implements Screen {
  abstract readonly name: string;
  abstract readonly description: string;
  abstract readonly actions: string[];
  readonly helpActions?: string[];
  readonly webRoute?: string;

  protected abstract readonly actionMap: Record<string, string>;

  execute(ctx: GameContext, action: string, args: string[]): ActionResult {
    const handlerName = this.actionMap[action];
    if (!handlerName) {
      return buildUnknownActionResult(this.name, action);
    }

    const handler = (this as unknown as Record<string, ActionHandler>)[handlerName];
    if (typeof handler !== 'function') {
      return buildUnknownActionResult(this.name, action);
    }

    return handler.call(this, ctx, args);
  }
}
