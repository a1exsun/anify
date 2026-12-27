import type { CoreSaveData } from '../types/engine.ts';

/** A world that is still being built. Engine gives every change of it an ID of its own. */
export const isDraftWorld = (worldId: string) => worldId.startsWith('draft-');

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
    // A draft may change or expire in the middle of a turn or a battle, which then never ends.
    canLeave: companion && (!locked || isDraftWorld(save.worldId)),
  };
}

// A bookmark, browser history entry or a local onboarding flag never replays the opening.
let opening: { uid: string; sessionId: string } | undefined;
export function allowOpening(uid: string, sessionId: string) { opening = { uid, sessionId }; }
export function clearOpening() { opening = undefined; }
export function canShowOpening(uid: string | undefined, save: CoreSaveData | null) {
  return Boolean(opening && opening.uid === uid && save?.adventure && save.adventure.prologueStep !== null
    && save.adventure.sessionId === opening.sessionId && !save.companion && !save.battleState);
}

export function freshOpening(save: CoreSaveData | null, sessionId: string, state: PaintingState) {
  const adventure = save?.adventure;
  return Boolean(sessionId && state.prologue === 'resume' && !state.pending && !save?.companion && !save?.battleState
    && adventure?.prologueStep === 0 && adventure.sessionId === sessionId && adventure.phase === 'active'
    && adventure.gmThreadId === null);
}
