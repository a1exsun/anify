# Mobile Launch Readiness

## Required Automated Checks

- `pnpm run verify:mobile`
- `pnpm run ci:guard`

## Manual Device Checks

Run on iPhone Safari and Android Chrome:

1. New user reaches `/landing`, selects language, creates character, and reaches `/intro`.
2. `/intro` advances through all images and lands in `/adventure`.
3. `/` shows character portrait, status, menu buttons, and bottom navigation without horizontal scroll.
4. Text chat mode opens, focuses input, sends a message, and leaves input visible above the keyboard.
5. `/explore` loads the mobile scene, shows joystick/action controls, and does not overlap the music button.
6. Map opens from explore, displays current node, travels to an adventure area, and closes.
7. Shop opens from explore, adds a healing potion, purchases it, and keeps the purchase bar visible.
8. `/adventure` shows GM text, choices, return scroll modal, and focused input without keyboard obstruction.
9. Encounter starts battle, battle action grid is visible, Attack returns to adventure after win.
10. Backgrounding and returning to the browser does not leave controls stuck in pressed state.
11. Rotating the device does not create horizontal scroll or hidden primary actions.
12. Slow network scene loading shows progress or recoverable error UI.

## Release Gate

Mobile release is blocked if any of the following are true:

- A launch-critical route has horizontal overflow.
- A primary action is outside the viewport.
- Keyboard focus hides the active input.
- A shared panel has multiple competing scroll regions on a phone viewport.
- Explore controls overlap each other, the dock, or the music button.
- Engine save or codex-shell streaming integration fails during the manual device checks.
