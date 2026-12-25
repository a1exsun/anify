/**
 * Detect whether the current device is mobile.
 * Uses touch capability + viewport width (same heuristic as MobileControls).
 */
export function isMobileDevice(): boolean {
  const hasTouch =
    "ontouchstart" in window || navigator.maxTouchPoints > 0;

  return hasTouch && window.innerWidth <= 1024;
}
