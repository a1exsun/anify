import type { CoreSaveData } from '../types/engine.ts';

export interface PaintingState {
  prologue?: 'available' | 'resume' | 'completed' | 'unavailable';
  pending?: boolean;
}

/** Save fields always take precedence over an inconsistent or stale start offer. */
export function paintingActions(save: CoreSaveData, state: PaintingState) {
  const battle = Boolean(save.battleState);
  const companion = Boolean(save.companion);
  const adventure = save.adventure;
  const resume = battle || companion || adventure || save.pendingAdventureOriginAreaId || state.prologue === 'resume';
  const locked = battle || Boolean(state.pending || save.pendingAdventureOriginAreaId)
    || Boolean(adventure && (adventure.phase !== 'active' || save.resumeCheckpoint.stateNode !== 'adventure.await_choice'));
  return {
    destination: battle ? '/battle' as const : resume ? '/adventure' as const : null,
    canStart: !resume && !locked && state.prologue === 'available',
    canContinue: !resume && !locked && state.prologue === 'completed',
    canSwitch: !locked && !companion,
    canLeave: !locked && companion,
  };
}

// A bookmark, browser history entry or a local onboarding flag never replays the opening.
let opening: { uid: string; sessionId: string } | undefined;
export function allowOpening(uid: string, sessionId: string) { opening = { uid, sessionId }; }
export function clearOpening() { opening = undefined; }
export function canShowOpening(uid: string | undefined, save: CoreSaveData | null) {
  return Boolean(opening && opening.uid === uid && save?.adventure?.campaignZero
    && save.adventure.sessionId === opening.sessionId && !save.companion && !save.battleState);
}

export function freshOpening(save: CoreSaveData | null, sessionId: string, state: PaintingState) {
  const adventure = save?.adventure;
  return Boolean(sessionId && state.prologue === 'resume' && !state.pending && !save?.companion && !save?.battleState
    && adventure?.campaignZero && adventure.sessionId === sessionId && adventure.phase === 'active'
    && adventure.turnCount === 1 && adventure.gmThreadId === null && adventure.showcase === 0);
}
