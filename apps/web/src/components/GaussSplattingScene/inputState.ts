/**
 * Shared input state for mobile controls.
 * This allows the VirtualJoystick UI components to communicate with
 * the 3D PlayerController and CameraController without prop drilling.
 */

export interface InputState {
  /** Whether movement is disabled (e.g., when dialog is open) */
  disabled: boolean;
  /** Whether interact input is currently pressed */
  interactPressed: boolean;
  /** Whether jump is requested (consumed after one frame) */
  jump: boolean;
  /** Whether jump input is currently pressed */
  jumpPressed: boolean;
  /** Whether player movement is disabled but camera yaw can still rotate */
  movementLocked: boolean;
  /** Disable vertical look input without changing current pitch */
  pitchInputLocked: boolean;
  /** Lock pitch to 0 (horizontal). Yaw still free. */
  pitchLocked: boolean;
  /** Look joystick: -1 to 1 for each axis */
  look: { x: number; y: number };
  /** Movement joystick: -1 to 1 for each axis */
  move: { x: number; y: number };
  /** Whether sprint is active */
  run: boolean;
}

// Module-level state that persists across renders
export const inputState: InputState = {
  disabled: false,
  interactPressed: false,
  jump: false,
  jumpPressed: false,
  movementLocked: false,
  pitchInputLocked: false,
  pitchLocked: false,
  look: { x: 0, y: 0 },
  move: { x: 0, y: 0 },
  run: false,
};

const actionStateListeners = new Set<() => void>();

function notifyActionStateListeners() {
  actionStateListeners.forEach((listener) => listener());
}

export function resetLookInput() {
  inputState.look.x = 0;
  inputState.look.y = 0;
}

export function resetMoveInput() {
  inputState.move.x = 0;
  inputState.move.y = 0;
}

export function setLookInput(x: number, y: number) {
  inputState.look.x = x;
  inputState.look.y = y;
}

export function setMoveInput(x: number, y: number) {
  inputState.move.x = x;
  inputState.move.y = y;
}

export function setPitchLocked(locked: boolean) {
  inputState.pitchLocked = locked;
}

export function setMovementLocked(locked: boolean) {
  inputState.movementLocked = locked;
}

export function setPitchInputLocked(locked: boolean) {
  inputState.pitchInputLocked = locked;
}

export function setInputDisabled(disabled: boolean) {
  inputState.disabled = disabled;
}

export function setRunning(running: boolean) {
  if (inputState.run === running) {
    return;
  }
  inputState.run = running;
  notifyActionStateListeners();
}

export function setJumpPressed(pressed: boolean) {
  if (inputState.jumpPressed === pressed) {
    return;
  }
  inputState.jumpPressed = pressed;
  notifyActionStateListeners();
}

export function setInteractPressed(pressed: boolean) {
  if (inputState.interactPressed === pressed) {
    return;
  }
  inputState.interactPressed = pressed;
  notifyActionStateListeners();
}

export function subscribeActionState(listener: () => void) {
  actionStateListeners.add(listener);
  return () => {
    actionStateListeners.delete(listener);
  };
}

export function getRunningSnapshot() {
  return inputState.run;
}

export function getJumpPressedSnapshot() {
  return inputState.jumpPressed;
}

export function getInteractPressedSnapshot() {
  return inputState.interactPressed;
}

export function triggerJump() {
  inputState.jump = true;
}

export function triggerInteract() {
  // Dispatch a synthetic 'E' keydown event to trigger interaction points
  window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyE" }));
}

/** Whether the scene has no user interaction (idle). Used by SplatMeshComponent to skip update(). */
export let sceneIdle = false;

export function setSceneIdle(idle: boolean) {
  sceneIdle = idle;
}
