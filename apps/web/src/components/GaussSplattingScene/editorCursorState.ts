let boundaryCursorPosition: { x: number; z: number } | null = null;
let interactionCursorPosition: [number, number, number] = [0, 0, 0];

export function getBoundaryCursorPosition(): { x: number; z: number } | null {
  return boundaryCursorPosition ? { ...boundaryCursorPosition } : null;
}

export function setBoundaryCursorPosition(position: { x: number; z: number } | null): void {
  boundaryCursorPosition = position ? { ...position } : null;
}

export function getCursorWorldPosition(): [number, number, number] {
  return [...interactionCursorPosition];
}

export function setCursorWorldPosition(position: [number, number, number]): void {
  interactionCursorPosition = [...position];
}
