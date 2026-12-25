# Mobile Launch Readiness

## Required Automated Checks

- `pnpm run verify:mobile`
- `pnpm run ci:guard`

The two Explore tests of `verify:mobile` still look for the joystick, action buttons and shop of the old 3D scene, so they fail until they are rewritten for the embedded scene.

## Manual Device Checks

Run on iPhone Safari and Android Chrome:

1. New user reaches `/landing`, selects language, creates character, and reaches `/`.
2. Starting the prologue from the painting in `/explore` opens `/intro`, which advances through all images and lands in `/adventure`.
3. `/` shows character portrait, status, menu buttons, and bottom navigation without horizontal scroll.
4. Text chat mode opens, focuses input, sends a message, and leaves input visible above the keyboard.
5. `/explore` loads the embedded scene, or shows the compatibility message with a way home, and the top dock does not overlap the music button.
6. Map opens from the top dock, shows the areas of the realm and the current one, and closes. It is read-only.
7. Character, inventory and task panels open from the top dock, scroll inside their frame, and close.
8. `/adventure` shows GM text, choices, the quick actions menu with the return to town, and focused input without keyboard obstruction.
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
- The Explore scene status, the top dock or the music button overlap each other.
- Engine save or codex-shell streaming integration fails during the manual device checks.
